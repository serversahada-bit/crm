import mysql from 'mysql2/promise';

// Dua database:
// - SUMBER (DB_*): data order milik sistem lain (data_transaksi, tracking, data_customer, ...). Hanya dibaca.
// - APLIKASI (APP_DB_*): tabel milik CRM sendiri (login_crm, crm_*): akun, inputan, kampanye, pembagian, dst.
// Bila APP_DB_NAME kosong, tabel aplikasi ikut di database sumber (perilaku lama), dan hanya ada satu pool.
const globalForDb = globalThis as unknown as { crmPool?: mysql.Pool; crmAppPool?: mysql.Pool };

interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
}

const SOURCE_DB: DbConfig = {
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'dataslu',
};

const APP_DB: DbConfig | null = process.env.APP_DB_NAME
  ? {
      host: process.env.APP_DB_HOST ?? '127.0.0.1',
      port: Number(process.env.APP_DB_PORT ?? 3306),
      user: process.env.APP_DB_USER ?? 'root',
      password: process.env.APP_DB_PASSWORD ?? '',
      database: process.env.APP_DB_NAME,
    }
  : null;

/** true = tabel aplikasi disimpan di database tersendiri (APP_DB_NAME diisi). */
export const APP_DB_SEPARATE = APP_DB !== null;

const isLocalHost = (host: string) => ['127.0.0.1', 'localhost', '::1'].includes(host);

/** Koneksi putus di jalan (biasanya proxy/router menutup koneksi TCP yang lama diam). */
const LOST_CODES = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST']);

function isConnectionLost(err: unknown): boolean {
  return LOST_CODES.has((err as { code?: string })?.code ?? '');
}

/** Hanya query baca yang aman diulang; INSERT/UPDATE bisa saja sudah sempat dijalankan server. */
function isReadQuery(sql: unknown): boolean {
  const text = typeof sql === 'string' ? sql : (sql as { sql?: string })?.sql ?? '';
  return /^\s*(SELECT|SHOW|WITH)\b/i.test(text);
}

/** Sesi database memakai WIB (lihat createPool). */
export const DB_WIB = process.env.NODE_ENV === 'production';

function createPool(config: DbConfig): mysql.Pool {
  const pool = mysql.createPool({
    ...config,
    connectionLimit: 5,
    dateStrings: true,
    // Database diakses lewat internet: kompresi protokol MySQL memangkas waktu muat seluruh order ±150 s -> ±23 s.
    // Database di komputer yang sama tidak perlu dikompres.
    compress: !isLocalHost(config.host),
    // Database di server lain (mis. Coolify lewat port publik): koneksi yang lama diam bisa diputus jaringan
    // tanpa pemberitahuan. Keep-alive menjaga koneksi tetap hidup, dan koneksi yang diam > 20 detik ditutup sendiri.
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    maxIdle: 2,
    idleTimeout: 20_000,
  });

  // Jam database = WIB: NOW() / CURRENT_TIMESTAMP / CURDATE() memakai waktu Indonesia, bukan UTC bawaan server MySQL.
  // Hanya di produksi, bersamaan dengan migrasi data lama (src/lib/migrasiWib.ts); saat dev data lama masih UTC
  // karena server produksi versi lama masih menulis UTC sampai versi ini di-deploy.
  if (DB_WIB) pool.on('connection', (conn) => conn.query("SET time_zone = '+07:00'"));

  // Bila koneksi dari pool ternyata sudah putus, pool membuangnya; query baca cukup diulang sekali dengan koneksi baru.
  const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  pool.query = (async (...args: unknown[]) => {
    try {
      return await query(...args);
    } catch (err) {
      if (!isConnectionLost(err) || !isReadQuery(args[0])) throw err;
      return query(...args);
    }
  }) as typeof pool.query;
  return pool;
}

// Pool dipakai ulang, termasuk saat hot reload di mode dev.
/** Database sumber (DB_*): data order dari sistem lain. Hanya untuk dibaca. */
export const sourcePool = globalForDb.crmPool ?? createPool(SOURCE_DB);

/** Database aplikasi (APP_DB_*): semua tabel milik CRM. Sama dengan sourcePool bila APP_DB_NAME kosong. */
export const pool = APP_DB ? (globalForDb.crmAppPool ?? createPool(APP_DB)) : sourcePool;

if (process.env.NODE_ENV !== 'production') {
  globalForDb.crmPool = sourcePool;
  if (APP_DB) globalForDb.crmAppPool = pool;
}

/**
 * Tambah kolom yang belum ada ke tabel milik aplikasi (MySQL tidak punya ADD COLUMN IF NOT EXISTS).
 * `columns` = { nama_kolom: 'definisi', ... }, mis. { valid_pada: 'DATETIME NULL' }.
 */
export async function ensureColumns(table: string, columns: Record<string, string>): Promise<void> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    [table],
  );
  const have = new Set(rows.map((r) => String(r.name).toLowerCase()));
  const missing = Object.entries(columns).filter(([name]) => !have.has(name.toLowerCase()));
  if (missing.length) await pool.query(`ALTER TABLE ${table} ${missing.map(([name, ddl]) => `ADD COLUMN ${name} ${ddl}`).join(', ')}`);
}

/** Jam sekarang di WIB, "YYYY-MM-DD HH:MM:SS" (tidak bergantung pada zona waktu server / database). */
export function nowWib(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
}
