// Biaya CRM di luar data transaksi yang tetap dicatat manual: Qontak, toples, gelas, Google Drive, pulsa, dll.
// Voucher / diskon ongkir, free produk, dan hadiah dihitung otomatis dari data transaksi (lihat crmOrders.ts).
import type { RowDataPacket } from 'mysql2';
import { pool } from './db';
import { COST_CATEGORIES, CostCategory, isCostCategory } from './biayaLainForm';
import { monthRange } from './promoForm';

export { COST_CATEGORIES, isCostCategory };
export type { CostCategory };

export const COST_TABLE = 'crm_biaya_lain';


export interface CostRecord {
  id: number;
  tanggal: string;
  kategori: CostCategory;
  jumlah: number;
  keterangan: string;
  by: string;
}

const tableReady = globalThis as unknown as { crmBiayaLainTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmBiayaLainTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${COST_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         kategori VARCHAR(30) NOT NULL,
         jumlah BIGINT NOT NULL DEFAULT 0,
         keterangan VARCHAR(300) NOT NULL DEFAULT '',
         dicatat_oleh VARCHAR(50) NULL,
         dicatat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         KEY idx_${COST_TABLE}_tanggal (tanggal)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmBiayaLainTable = undefined;
      throw err;
    });
  return tableReady.crmBiayaLainTable;
}

export async function listCosts(month: string): Promise<CostRecord[]> {
  await ensureTable();
  const [from, to] = monthRange(month);
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, kategori, jumlah, keterangan, dicatat_oleh FROM ${COST_TABLE} WHERE tanggal BETWEEN ? AND ? ORDER BY tanggal DESC, id DESC`,
    [from, to],
  );
  return rows
    .filter((r) => isCostCategory(r.kategori))
    .map((r) => ({ id: r.id, tanggal: r.tanggal, kategori: r.kategori, jumlah: Number(r.jumlah), keterangan: r.keterangan, by: r.dicatat_oleh ?? '' }));
}

export async function addCost(c: Omit<CostRecord, 'id' | 'by'>, by: string): Promise<void> {
  await ensureTable();
  await pool.query(`INSERT INTO ${COST_TABLE} (tanggal, kategori, jumlah, keterangan, dicatat_oleh) VALUES (?, ?, ?, ?, ?)`, [
    c.tanggal,
    c.kategori,
    c.jumlah,
    c.keterangan,
    by,
  ]);
}

export async function deleteCost(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${COST_TABLE} WHERE id = ?`, [id]);
}
