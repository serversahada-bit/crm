import mysql from 'mysql2/promise';

const globalForDb = globalThis as unknown as { crmPool?: mysql.Pool };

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

function createPool(): mysql.Pool {
  const pool = mysql.createPool({
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'dataslu',
    connectionLimit: 5,
    dateStrings: true,
    // Database diakses lewat internet: kompresi protokol MySQL memangkas waktu muat seluruh order ±150 s -> ±23 s.
    compress: true,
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

// Satu pool dipakai ulang, termasuk saat hot reload di mode dev.
export const pool = globalForDb.crmPool ?? createPool();

if (process.env.NODE_ENV !== 'production') globalForDb.crmPool = pool;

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
