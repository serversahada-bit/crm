// Penyimpanan progres harian CS: satu baris per tanggal, tim, nama CS, dan produk.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { monthRange } from './promoForm';
import { isProgresProduct, isProgresTeam, PROGRES_FIELDS, PROGRES_PRODUCTS, ProgresProduct, ProgresRecord, ProgresTeam, ProgresValues } from './progresForm';

export const PROGRES_TABLE = 'crm_progres_cs';

const tableReady = globalThis as unknown as { crmProgresTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmProgresTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${PROGRES_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         tim VARCHAR(10) NOT NULL COMMENT 'CSO / CRM',
         nama VARCHAR(100) NOT NULL COMMENT 'nama CS',
         produk VARCHAR(20) NOT NULL,
         leads INT NOT NULL DEFAULT 0,
         alamat INT NOT NULL DEFAULT 0 COMMENT 'jumlah closing (alamat masuk)',
         box INT NOT NULL DEFAULT 0,
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         UNIQUE KEY uq_${PROGRES_TABLE} (tanggal, tim, nama, produk)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmProgresTable = undefined;
      throw err;
    });
  return tableReady.crmProgresTable;
}

const FIELD_COLUMNS = PROGRES_FIELDS.map((f) => f.key).join(', ');

/** Semua data satu bulan ("YYYY-MM"). */
export function listMonth(month: string): Promise<ProgresRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua progres pada rentang tanggal from..to (inklusif, "YYYY-MM-DD"), urut tanggal, tim, nama, lalu urutan produk. */
export async function listRange(from: string, to: string): Promise<ProgresRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, tim, nama, produk, ${FIELD_COLUMNS}, diubah_oleh, diubah_pada FROM ${PROGRES_TABLE}
      WHERE tanggal BETWEEN ? AND ?
      ORDER BY tanggal, tim DESC, nama, FIELD(produk, ?)`,
    [from, to, PROGRES_PRODUCTS.map((p) => p.code)],
  );
  return rows
    .filter((row) => isProgresTeam(row.tim) && isProgresProduct(row.produk))
    .map((row) => ({
      id: row.id,
      tanggal: row.tanggal,
      tim: row.tim,
      nama: row.nama,
      produk: row.produk,
      values: Object.fromEntries(PROGRES_FIELDS.map((f) => [f.key, Number(row[f.key])])) as ProgresValues,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Nama CS yang pernah diisi per tim, untuk saran di form. */
export async function listNames(): Promise<Record<ProgresTeam, string[]>> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT DISTINCT tim, nama FROM ${PROGRES_TABLE} ORDER BY nama`);
  const names: Record<ProgresTeam, string[]> = { CSO: [], CRM: [] };
  for (const row of rows) if (isProgresTeam(row.tim)) names[row.tim].push(row.nama);
  return names;
}

export interface ProgresInput {
  tanggal: string;
  tim: ProgresTeam;
  nama: string;
  produk: ProgresProduct;
  values: ProgresValues;
}

function isDuplicate(err: unknown): boolean {
  return (err as { code?: string })?.code === 'ER_DUP_ENTRY';
}

const SETTERS = `tanggal = ?, tim = ?, nama = ?, produk = ?, ${PROGRES_FIELDS.map((f) => `${f.key} = ?`).join(', ')}, diubah_oleh = ?`;

function setterArgs(input: ProgresInput, by: string): unknown[] {
  return [input.tanggal, input.tim, input.nama, input.produk, ...PROGRES_FIELDS.map((f) => input.values[f.key]), by];
}

/** 'duplikat' bila kombinasi tanggal, tim, nama, produk sudah ada. */
export async function createProgres(input: ProgresInput, by: string): Promise<'ok' | 'duplikat'> {
  await ensureTable();
  try {
    await pool.query(`INSERT INTO ${PROGRES_TABLE} SET ${SETTERS}`, setterArgs(input, by));
    return 'ok';
  } catch (err) {
    if (isDuplicate(err)) return 'duplikat';
    throw err;
  }
}

/** 'hilang' bila data sudah dihapus, 'duplikat' bila bentrok dengan baris lain. */
export async function updateProgres(id: number, input: ProgresInput, by: string): Promise<'ok' | 'duplikat' | 'hilang'> {
  await ensureTable();
  try {
    const [res] = await pool.query<ResultSetHeader>(`UPDATE ${PROGRES_TABLE} SET ${SETTERS} WHERE id = ?`, [...setterArgs(input, by), id]);
    return res.affectedRows > 0 ? 'ok' : 'hilang';
  } catch (err) {
    if (isDuplicate(err)) return 'duplikat';
    throw err;
  }
}

export async function deleteProgres(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${PROGRES_TABLE} WHERE id = ?`, [id]);
}
