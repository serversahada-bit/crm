// Penyimpanan omset & biaya promo harian: satu baris per tanggal per produk.
import type { RowDataPacket } from 'mysql2';
import { pool } from './db';
import {
  emptyDay,
  isPromoProduct,
  monthRange,
  parseMoney,
  parseSheetDate,
  PROMO_FIELDS,
  PROMO_PRODUCTS,
  PromoDay,
  PromoEntry,
  PromoProduct,
  PromoRecord,
  PromoValues,
  splitSheetLine,
  toEntry,
} from './promoForm';

export const PROMO_TABLE = 'crm_promo_harian';

const tableReady = globalThis as unknown as { crmPromoTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmPromoTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${PROMO_TABLE} (
         tanggal DATE NOT NULL,
         produk VARCHAR(20) NOT NULL,
         omset BIGINT NOT NULL DEFAULT 0,
         voucher_ongkir BIGINT NOT NULL DEFAULT 0,
         ongkir BIGINT NOT NULL DEFAULT 0,
         free_produk BIGINT NOT NULL DEFAULT 0,
         hadiah BIGINT NOT NULL DEFAULT 0,
         cashback BIGINT NOT NULL DEFAULT 0,
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         PRIMARY KEY (tanggal, produk)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmPromoTable = undefined;
      throw err;
    });
  return tableReady.crmPromoTable;
}

const FIELD_COLUMNS = PROMO_FIELDS.map((f) => f.key).join(', ');

async function selectRecords(whereSql: string, args: unknown[]): Promise<PromoRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT tanggal, produk, ${FIELD_COLUMNS}, diubah_oleh, diubah_pada FROM ${PROMO_TABLE}
      WHERE ${whereSql} ORDER BY tanggal, FIELD(produk, ?)`,
    [...args, PROMO_PRODUCTS.map((p) => p.code)],
  );
  return rows
    .filter((row) => isPromoProduct(row.produk))
    .map((row) => ({
      tanggal: row.tanggal,
      produk: row.produk,
      values: Object.fromEntries(PROMO_FIELDS.map((f) => [f.key, Number(row[f.key])])) as PromoValues,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Semua isian satu bulan ("YYYY-MM"), urut tanggal lalu produk. */
export function listMonth(month: string): Promise<PromoRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua isian pada rentang tanggal from..to (inklusif, "YYYY-MM-DD"), urut tanggal lalu produk. */
export function listRange(from: string, to: string): Promise<PromoRecord[]> {
  return selectRecords('tanggal BETWEEN ? AND ?', [from, to]);
}

export async function findDay(tanggal: string): Promise<PromoEntry | null> {
  const records = await selectRecords('tanggal = ?', [tanggal]);
  return records.length ? toEntry(tanggal, records) : null;
}

/** Simpan (tambah atau timpa) isian per tanggal per produk. */
export async function saveRows(rows: { tanggal: string; produk: PromoProduct; values: PromoValues }[], by: string): Promise<void> {
  if (rows.length === 0) return;
  await ensureTable();
  const values = rows.map(({ tanggal, produk, values: v }) => [tanggal, produk, ...PROMO_FIELDS.map((f) => v[f.key]), by]);
  const updates = PROMO_FIELDS.map((f) => `${f.key} = VALUES(${f.key})`).join(', ');
  await pool.query(
    `INSERT INTO ${PROMO_TABLE} (tanggal, produk, ${FIELD_COLUMNS}, diubah_oleh) VALUES ?
     ON DUPLICATE KEY UPDATE ${updates}, diubah_oleh = VALUES(diubah_oleh)`,
    [values],
  );
}

/** Hapus satu produk pada tanggal tsb, atau semua produknya bila `produk` kosong. */
export async function deleteDay(tanggal: string, produk?: PromoProduct): Promise<void> {
  await ensureTable();
  if (produk) await pool.query(`DELETE FROM ${PROMO_TABLE} WHERE tanggal = ? AND produk = ?`, [tanggal, produk]);
  else await pool.query(`DELETE FROM ${PROMO_TABLE} WHERE tanggal = ?`, [tanggal]);
}

/**
 * Baca data yang di-copy dari sheet lama: kolom Tanggal lalu 6 angka untuk tiap produk (Gamamilk, Premium, Plus, Sereal).
 * Baris judul, baris Total, dan tanggal yang semua angkanya 0 dilewati.
 */
export function parseSheet(text: string): { tanggal: string; day: PromoDay }[] {
  const result = new Map<string, PromoDay>();
  for (const line of text.split(/\r?\n/)) {
    const cells = splitSheetLine(line);
    const tanggal = parseSheetDate(cells[0] ?? '');
    if (!tanggal) continue;
    const day = emptyDay();
    let any = false;
    PROMO_PRODUCTS.forEach((p, pi) =>
      PROMO_FIELDS.forEach((f, fi) => {
        const n = parseMoney(cells[1 + pi * PROMO_FIELDS.length + fi] ?? '');
        day[p.code][f.key] = n;
        if (n) any = true;
      }),
    );
    if (any) result.set(tanggal, day);
  }
  return [...result].map(([tanggal, day]) => ({ tanggal, day }));
}
