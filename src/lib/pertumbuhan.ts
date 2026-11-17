// Penyimpanan pertumbuhan tim CRM: satu baris per CS per bulan.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { PertumbuhanInput, PertumbuhanRecord } from './pertumbuhanForm';

export const PERTUMBUHAN_TABLE = 'crm_pertumbuhan_tim';

const tableReady = globalThis as unknown as { crmPertumbuhanTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmPertumbuhanTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${PERTUMBUHAN_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tahun SMALLINT NOT NULL,
         bulan TINYINT NOT NULL,
         cs VARCHAR(100) NOT NULL,
         target_alamat INT NULL,
         target_box INT NULL,
         capaian_alamat INT NULL,
         capaian_box INT NULL,
         cr_ro0 DECIMAL(7,2) NULL COMMENT 'persen',
         cr_ro1 DECIMAL(7,2) NULL COMMENT 'persen',
         upselling DECIMAL(7,2) NULL,
         catatan VARCHAR(300) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         UNIQUE KEY uq_${PERTUMBUHAN_TABLE} (tahun, bulan, cs)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmPertumbuhanTable = undefined;
      throw err;
    });
  return tableReady.crmPertumbuhanTable;
}

const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Data satu tahun, ditambah Desember tahun sebelumnya (untuk % pertumbuhan Januari). Urut CS lalu bulan. */
export async function listYear(tahun: number): Promise<PertumbuhanRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM ${PERTUMBUHAN_TABLE} WHERE tahun = ? OR (tahun = ? AND bulan = 12) ORDER BY cs, tahun, bulan`,
    [tahun, tahun - 1],
  );
  return rows.map((row) => ({
    id: row.id,
    tahun: row.tahun,
    bulan: row.bulan,
    cs: row.cs,
    targetAlamat: numOrNull(row.target_alamat),
    targetBox: numOrNull(row.target_box),
    capaianAlamat: numOrNull(row.capaian_alamat),
    capaianBox: numOrNull(row.capaian_box),
    crRo0: numOrNull(row.cr_ro0),
    crRo1: numOrNull(row.cr_ro1),
    upselling: numOrNull(row.upselling),
    catatan: row.catatan,
    by: row.diubah_oleh ?? '',
    at: row.diubah_pada,
  }));
}

const FIELDS = 'tahun, bulan, cs, target_alamat, target_box, capaian_alamat, capaian_box, cr_ro0, cr_ro1, upselling, catatan, diubah_oleh';
const values = (r: PertumbuhanInput, by: string) => [
  r.tahun,
  r.bulan,
  r.cs,
  r.targetAlamat,
  r.targetBox,
  r.capaianAlamat,
  r.capaianBox,
  r.crRo0,
  r.crRo1,
  r.upselling,
  r.catatan,
  by,
];

/** Simpan banyak baris; tahun + bulan + CS yang sudah ada ditimpa. */
export async function upsertPertumbuhan(rows: PertumbuhanInput[], by: string): Promise<void> {
  if (!rows.length) return;
  await ensureTable();
  const update = FIELDS.split(', ')
    .filter((c) => !['tahun', 'bulan', 'cs'].includes(c))
    .map((c) => `${c} = VALUES(${c})`)
    .join(', ');
  await pool.query(`INSERT INTO ${PERTUMBUHAN_TABLE} (${FIELDS}) VALUES ? ON DUPLICATE KEY UPDATE ${update}`, [rows.map((r) => values(r, by))]);
}

/** Ubah satu baris. 'duplikat' bila bulan + CS bentrok dengan baris lain, 'hilang' bila sudah dihapus. */
export async function updatePertumbuhan(id: number, input: PertumbuhanInput, by: string): Promise<'ok' | 'duplikat' | 'hilang'> {
  await ensureTable();
  try {
    const [res] = await pool.query<ResultSetHeader>(
      `UPDATE ${PERTUMBUHAN_TABLE} SET ${FIELDS.split(', ').map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...values(input, by), id],
    );
    return res.affectedRows > 0 ? 'ok' : 'hilang';
  } catch (err) {
    if ((err as { code?: string })?.code === 'ER_DUP_ENTRY') return 'duplikat';
    throw err;
  }
}

export async function deletePertumbuhan(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${PERTUMBUHAN_TABLE} WHERE id = ?`, [id]);
}
