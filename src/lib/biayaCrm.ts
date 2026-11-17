// Penyimpanan biaya CRM harian: satu baris per item biaya (satu tanggal boleh lebih dari satu).
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { BIAYA_FIELDS, BiayaRecord, BiayaValues, emptyBiaya } from './biayaCrmForm';
import { monthRange, parseMoney, parseSheetDate, splitSheetLine } from './promoForm';

export const BIAYA_TABLE = 'crm_biaya_harian';

const tableReady = globalThis as unknown as { crmBiayaTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmBiayaTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${BIAYA_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         keterangan VARCHAR(200) NOT NULL DEFAULT '',
         biaya_crm BIGINT NOT NULL DEFAULT 0 COMMENT 'biaya CRM/CSO',
         free_produk BIGINT NOT NULL DEFAULT 0,
         ongkir BIGINT NOT NULL DEFAULT 0,
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         KEY idx_${BIAYA_TABLE}_tanggal (tanggal)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmBiayaTable = undefined;
      throw err;
    });
  return tableReady.crmBiayaTable;
}

const FIELD_COLUMNS = BIAYA_FIELDS.map((f) => f.key).join(', ');

/** Semua data satu bulan ("YYYY-MM"). */
export function listMonth(month: string): Promise<BiayaRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua biaya pada rentang tanggal from..to (inklusif, "YYYY-MM-DD"), urut tanggal lalu urutan input. */
export async function listRange(from: string, to: string): Promise<BiayaRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, keterangan, ${FIELD_COLUMNS}, diubah_oleh, diubah_pada FROM ${BIAYA_TABLE}
      WHERE tanggal BETWEEN ? AND ? ORDER BY tanggal, id`,
    [from, to],
  );
  return rows.map((row) => ({
    id: row.id,
    tanggal: row.tanggal,
    keterangan: row.keterangan,
    values: Object.fromEntries(BIAYA_FIELDS.map((f) => [f.key, Number(row[f.key])])) as BiayaValues,
    by: row.diubah_oleh ?? '',
    at: row.diubah_pada,
  }));
}

export interface BiayaInput {
  tanggal: string;
  keterangan: string;
  values: BiayaValues;
}

export async function createBiaya(input: BiayaInput, by: string): Promise<void> {
  await ensureTable();
  await pool.query(
    `INSERT INTO ${BIAYA_TABLE} (tanggal, keterangan, ${FIELD_COLUMNS}, diubah_oleh) VALUES (?, ?, ${BIAYA_FIELDS.map(() => '?').join(', ')}, ?)`,
    [input.tanggal, input.keterangan, ...BIAYA_FIELDS.map((f) => input.values[f.key]), by],
  );
}

/** false bila data sudah dihapus orang lain. */
export async function updateBiaya(id: number, input: BiayaInput, by: string): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE ${BIAYA_TABLE} SET tanggal = ?, keterangan = ?, ${BIAYA_FIELDS.map((f) => `${f.key} = ?`).join(', ')}, diubah_oleh = ? WHERE id = ?`,
    [input.tanggal, input.keterangan, ...BIAYA_FIELDS.map((f) => input.values[f.key]), by, id],
  );
  return res.affectedRows > 0;
}

export async function deleteBiaya(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${BIAYA_TABLE} WHERE id = ?`, [id]);
}

/** Ganti semua biaya pada tanggal-tanggal yang ada di data impor dengan isi impor. */
export async function replaceDates(inputs: BiayaInput[], by: string): Promise<void> {
  if (inputs.length === 0) return;
  await ensureTable();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${BIAYA_TABLE} WHERE tanggal IN (?)`, [[...new Set(inputs.map((i) => i.tanggal))]]);
    await conn.query(`INSERT INTO ${BIAYA_TABLE} (tanggal, keterangan, ${FIELD_COLUMNS}, diubah_oleh) VALUES ?`, [
      inputs.map((i) => [i.tanggal, i.keterangan, ...BIAYA_FIELDS.map((f) => i.values[f.key]), by]),
    ]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Baca data yang di-copy dari sheet lama: Tanggal, Keterangan, CRM/CSO, Free Produk, Ongkir (kolom 60% & Total diabaikan).
 * Baris judul, baris Total, dan baris yang semua angkanya 0 dilewati.
 */
export function parseSheet(text: string, month: string): BiayaInput[] {
  const result: BiayaInput[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = splitSheetLine(line);
    const tanggal = parseSheetDate(cells[0] ?? '', month);
    if (!tanggal) continue;
    const values = emptyBiaya();
    BIAYA_FIELDS.forEach((f, i) => (values[f.key] = parseMoney(cells[2 + i] ?? '')));
    if (BIAYA_FIELDS.every((f) => values[f.key] === 0)) continue;
    result.push({ tanggal, keterangan: (cells[1] ?? '').trim().slice(0, 200), values });
  }
  return result;
}
