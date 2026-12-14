// Hasil follow-up CS per order retur (kode booking), supaya CS tidak perlu mencatat di spreadsheet terpisah.
import type { RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';
import { FuRecord, FuStatus, isFuStatus } from './returFuForm';

export const FU_TABLE = 'crm_retur_fu';

const ready = globalThis as unknown as { crmReturFuTable?: Promise<void> };

function ensureTable(): Promise<void> {
  ready.crmReturFuTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${FU_TABLE} (
         kode_booking VARCHAR(40) NOT NULL PRIMARY KEY,
         hp VARCHAR(20) NOT NULL DEFAULT '',
         status VARCHAR(20) NOT NULL,
         catatan VARCHAR(300) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      ready.crmReturFuTable = undefined;
      throw err;
    });
  return ready.crmReturFuTable;
}

/** Semua catatan follow-up retur per kode booking (jumlahnya sebanyak order retur, beberapa ribu). */
export async function listFu(): Promise<Map<string, FuRecord>> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT kode_booking, status, catatan, diubah_oleh, diubah_pada FROM ${FU_TABLE}`);
  return new Map(
    rows
      .filter((r) => isFuStatus(r.status))
      .map((r) => [String(r.kode_booking), { status: r.status, catatan: r.catatan, by: r.diubah_oleh ?? '', at: String(r.diubah_pada) }]),
  );
}

/** Simpan follow-up satu order retur. status '' = hapus catatan (kembali "Belum di-FU"). */
export async function saveFu(kodeBooking: string, hp: string, status: FuStatus | '', catatan: string, by: string): Promise<void> {
  await ensureTable();
  if (!status) {
    await pool.query(`DELETE FROM ${FU_TABLE} WHERE kode_booking = ?`, [kodeBooking]);
    return;
  }
  await pool.query(
    `INSERT INTO ${FU_TABLE} (kode_booking, hp, status, catatan, diubah_oleh, diubah_pada) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE hp = VALUES(hp), status = VALUES(status), catatan = VALUES(catatan),
       diubah_oleh = VALUES(diubah_oleh), diubah_pada = VALUES(diubah_pada)`,
    [kodeBooking, hp, status, catatan, by, nowWib()],
  );
}
