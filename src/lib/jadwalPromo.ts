// Penyimpanan jadwal promo CRM: satu baris per promo per produk.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { isJpProduct, JadwalPromoInput, JadwalPromoRecord, JP_PRODUCTS, VALUE_CREATION } from './jadwalPromoForm';

export const JP_TABLE = 'crm_jadwal_promo';

const tableReady = globalThis as unknown as { crmJpTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmJpTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${JP_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         bulan CHAR(7) NOT NULL COMMENT 'YYYY-MM',
         tanggal DATE NULL COMMENT 'tanggal mulai blast; NULL = promo all day',
         produk VARCHAR(20) NOT NULL,
         promo VARCHAR(300) NOT NULL COMMENT 'jenis / hadiah promo',
         program VARCHAR(200) NOT NULL DEFAULT '',
         peruntukan VARCHAR(300) NOT NULL DEFAULT '',
         data_bulan VARCHAR(100) NOT NULL DEFAULT '',
         keterangan VARCHAR(500) NOT NULL DEFAULT '',
         jadwal_desain VARCHAR(200) NOT NULL DEFAULT '' COMMENT 'jadwal order desain & CW',
         jumlah_bonus INT NULL,
         sisa_bonus INT NULL,
         capaian_alamat INT NOT NULL DEFAULT 0,
         capaian_box INT NOT NULL DEFAULT 0,
         value_creation VARCHAR(100) NOT NULL DEFAULT '' COMMENT 'dipisah koma',
         evaluasi VARCHAR(500) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         KEY idx_${JP_TABLE}_bulan (bulan, produk)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmJpTable = undefined;
      throw err;
    });
  return tableReady.crmJpTable;
}

const intOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Semua promo pada bulan-bulan dari..sampai ("YYYY-MM", inklusif), urut bulan, produk, tanggal (all day di akhir). */
export async function listMonths(from: string, to: string): Promise<JadwalPromoRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM ${JP_TABLE} WHERE bulan BETWEEN ? AND ? ORDER BY bulan, FIELD(produk, ?), tanggal IS NULL, tanggal, id`,
    [from, to, JP_PRODUCTS.map((p) => p.code)],
  );
  return rows
    .filter((row) => isJpProduct(row.produk))
    .map((row) => ({
      id: row.id,
      bulan: row.bulan,
      tanggal: row.tanggal ?? '',
      produk: row.produk,
      promo: row.promo,
      program: row.program,
      peruntukan: row.peruntukan,
      dataBulan: row.data_bulan,
      keterangan: row.keterangan,
      jadwalDesain: row.jadwal_desain,
      jumlahBonus: intOrNull(row.jumlah_bonus),
      sisaBonus: intOrNull(row.sisa_bonus),
      alamat: Number(row.capaian_alamat),
      box: Number(row.capaian_box),
      valueCreation: String(row.value_creation || '')
        .split(',')
        .filter((v) => (VALUE_CREATION as readonly string[]).includes(v)),
      evaluasi: row.evaluasi,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Promo yang mulai blast di rentang tanggal from..to; promo all day ikut bila bulannya tersentuh rentang. */
export async function listRangeDates(from: string, to: string): Promise<JadwalPromoRecord[]> {
  const rows = await listMonths(from.slice(0, 7), to.slice(0, 7));
  return rows.filter((r) => !r.tanggal || (r.tanggal >= from && r.tanggal <= to));
}

export function listMonth(month: string): Promise<JadwalPromoRecord[]> {
  return listMonths(month, month);
}

const COLS =
  'bulan, tanggal, produk, promo, program, peruntukan, data_bulan, keterangan, jadwal_desain, jumlah_bonus, sisa_bonus, capaian_alamat, capaian_box, value_creation, evaluasi, diubah_oleh';

const values = (r: JadwalPromoInput, by: string) => [
  r.bulan,
  r.tanggal || null,
  r.produk,
  r.promo,
  r.program,
  r.peruntukan,
  r.dataBulan,
  r.keterangan,
  r.jadwalDesain,
  r.jumlahBonus,
  r.sisaBonus,
  r.alamat,
  r.box,
  r.valueCreation.join(','),
  r.evaluasi,
  by,
];

export async function createPromos(rows: JadwalPromoInput[], by: string): Promise<void> {
  if (!rows.length) return;
  await ensureTable();
  await pool.query(`INSERT INTO ${JP_TABLE} (${COLS}) VALUES ?`, [rows.map((r) => values(r, by))]);
}

/** Tambah satu promo (dari tabel isian), mengembalikan id-nya. */
export async function createPromo(input: JadwalPromoInput, by: string): Promise<number> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${JP_TABLE} (${COLS}) VALUES (?)`, [values(input, by)]);
  return res.insertId;
}

/** false bila data sudah dihapus orang lain. */
export async function updatePromo(id: number, input: JadwalPromoInput, by: string): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE ${JP_TABLE} SET ${COLS.split(', ').map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...values(input, by), id],
  );
  return res.affectedRows > 0;
}

/** Upload file: semua promo di bulan-bulan `months` diganti isi file (upload ulang tidak dobel), dalam satu transaksi. */
export async function replaceMonths(months: string[], rows: JadwalPromoInput[], by: string): Promise<void> {
  await ensureTable();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (months.length) await conn.query(`DELETE FROM ${JP_TABLE} WHERE bulan IN (?)`, [months]);
    if (rows.length) await conn.query(`INSERT INTO ${JP_TABLE} (${COLS}) VALUES ?`, [rows.map((r) => values(r, by))]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function deletePromo(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${JP_TABLE} WHERE id = ?`, [id]);
}
