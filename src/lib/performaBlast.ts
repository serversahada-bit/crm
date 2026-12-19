// Penyimpanan performa blast CRM: satu baris per tanggal per produk.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { BlastValues, PB_PRODUCTS, PbProduct, PerformaRecord, RESULT_FIELDS, SPEND_FIELDS } from './performaBlastForm';
import { isJpProduct } from './jadwalPromoForm';
import { monthRange } from './promoForm';

export const PB_TABLE = 'crm_performa_blast';

/** Nama kolom database per isian. */
const COLUMN: Record<keyof BlastValues, string> = {
  costChat: 'cost_chat',
  ongkir: 'ongkir',
  promoHadiah: 'promo_hadiah',
  promoCb: 'promo_cb',
  freeProduk: 'free_produk',
  data: 'data_blast',
  closing: 'closing',
  box: 'box',
  omset: 'omset',
};
const KEYS = [...SPEND_FIELDS, ...RESULT_FIELDS].map((f) => f.key);

const tableReady = globalThis as unknown as { crmPbTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmPbTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${PB_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         produk VARCHAR(20) NOT NULL,
         ${KEYS.map((k) => `${COLUMN[k]} BIGINT NOT NULL DEFAULT 0`).join(',\n         ')},
         catatan VARCHAR(300) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         UNIQUE KEY uq_${PB_TABLE} (tanggal, produk)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmPbTable = undefined;
      throw err;
    });
  return tableReady.crmPbTable;
}

export function listMonth(month: string): Promise<PerformaRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua data pada rentang tanggal from..to (inklusif), urut tanggal lalu produk. */
export async function listRange(from: string, to: string): Promise<PerformaRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, produk, ${KEYS.map((k) => COLUMN[k]).join(', ')}, catatan, diubah_oleh, diubah_pada
       FROM ${PB_TABLE} WHERE tanggal BETWEEN ? AND ? ORDER BY tanggal, FIELD(produk, ?)`,
    [from, to, PB_PRODUCTS.map((p) => p.code)],
  );
  return rows
    .filter((row) => isJpProduct(row.produk))
    .map((row) => ({
      id: row.id,
      tanggal: row.tanggal,
      produk: row.produk,
      values: Object.fromEntries(KEYS.map((k) => [k, Number(row[COLUMN[k]])])) as BlastValues,
      catatan: row.catatan,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

export interface PerformaInput {
  tanggal: string;
  produk: PbProduct;
  values: BlastValues;
  catatan: string;
}

const UPSERT = `INSERT INTO ${PB_TABLE} (tanggal, produk, ${KEYS.map((k) => COLUMN[k]).join(', ')}, catatan, diubah_oleh) VALUES ?
  ON DUPLICATE KEY UPDATE ${KEYS.map((k) => `${COLUMN[k]} = VALUES(${COLUMN[k]})`).join(', ')}, catatan = VALUES(catatan), diubah_oleh = VALUES(diubah_oleh)`;

/** Simpan banyak baris; tanggal + produk yang sudah ada ditimpa. */
export async function upsertPerforma(rows: PerformaInput[], by: string): Promise<void> {
  if (!rows.length) return;
  await ensureTable();
  await pool.query(UPSERT, [rows.map((r) => [r.tanggal, r.produk, ...KEYS.map((k) => r.values[k]), r.catatan, by])]);
}

/** Tambah satu baris dari tabel isian; 'duplikat' bila tanggal + produk sudah ada. */
export async function insertPerforma(input: PerformaInput, by: string): Promise<number | 'duplikat'> {
  await ensureTable();
  try {
    const [res] = await pool.query<ResultSetHeader>(
      `INSERT INTO ${PB_TABLE} (tanggal, produk, ${KEYS.map((k) => COLUMN[k]).join(', ')}, catatan, diubah_oleh) VALUES (?)`,
      [[input.tanggal, input.produk, ...KEYS.map((k) => input.values[k]), input.catatan, by]],
    );
    return res.insertId;
  } catch (err) {
    if ((err as { code?: string })?.code === 'ER_DUP_ENTRY') return 'duplikat';
    throw err;
  }
}

/** Ubah satu baris (termasuk pindah tanggal/produk). 'duplikat' bila bentrok dengan baris lain, 'hilang' bila sudah dihapus. */
export async function updatePerforma(id: number, input: PerformaInput, by: string): Promise<'ok' | 'duplikat' | 'hilang'> {
  await ensureTable();
  try {
    const [res] = await pool.query<ResultSetHeader>(
      `UPDATE ${PB_TABLE} SET tanggal = ?, produk = ?, ${KEYS.map((k) => `${COLUMN[k]} = ?`).join(', ')}, catatan = ?, diubah_oleh = ? WHERE id = ?`,
      [input.tanggal, input.produk, ...KEYS.map((k) => input.values[k]), input.catatan, by, id],
    );
    return res.affectedRows > 0 ? 'ok' : 'hilang';
  } catch (err) {
    if ((err as { code?: string })?.code === 'ER_DUP_ENTRY') return 'duplikat';
    throw err;
  }
}

export async function deletePerforma(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${PB_TABLE} WHERE id = ?`, [id]);
}
