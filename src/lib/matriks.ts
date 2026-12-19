// Penyimpanan matriks KPI: satu baris per poin matriks per divisi per bulan.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { DIVISI, Divisi, isDivisi, MatriksInput, MatriksRecord } from './matriksForm';

export const MATRIKS_TABLE = 'crm_matriks_kpi';

const tableReady = globalThis as unknown as { crmMatriksTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmMatriksTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${MATRIKS_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         bulan CHAR(7) NOT NULL COMMENT 'YYYY-MM',
         divisi VARCHAR(20) NOT NULL,
         urutan INT NOT NULL DEFAULT 0,
         matriks VARCHAR(300) NOT NULL,
         norm VARCHAR(200) NOT NULL DEFAULT '',
         result VARCHAR(200) NOT NULL DEFAULT '',
         argument VARCHAR(1000) NOT NULL DEFAULT '',
         koreksi VARCHAR(1000) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         KEY idx_${MATRIKS_TABLE}_bulan (bulan, divisi, urutan)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmMatriksTable = undefined;
      throw err;
    });
  return tableReady.crmMatriksTable;
}

/** Semua matriks satu bulan, urut divisi lalu nomor urut. */
export async function listMonth(bulan: string): Promise<MatriksRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT * FROM ${MATRIKS_TABLE} WHERE bulan = ? ORDER BY FIELD(divisi, ?), urutan, id`,
    [bulan, DIVISI.map((d) => d.code)],
  );
  return rows
    .filter((row) => isDivisi(row.divisi))
    .map((row) => ({
      id: row.id,
      bulan: row.bulan,
      divisi: row.divisi,
      urutan: row.urutan,
      matriks: row.matriks,
      norm: row.norm,
      result: row.result,
      argument: row.argument,
      koreksi: row.koreksi,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Bulan terakhir sebelum `bulan` yang punya matriks untuk divisi itu, atau null. */
export async function previousMonthWith(bulan: string, divisi: Divisi): Promise<string | null> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT MAX(bulan) AS bulan FROM ${MATRIKS_TABLE} WHERE bulan < ? AND divisi = ?`, [bulan, divisi]);
  return rows[0]?.bulan ?? null;
}

const COLS = 'bulan, divisi, urutan, matriks, norm, result, argument, koreksi, diubah_oleh';
const values = (r: MatriksInput, by: string) => [r.bulan, r.divisi, r.urutan, r.matriks, r.norm, r.result, r.argument, r.koreksi, by];

export async function createMatriks(rows: MatriksInput[], by: string): Promise<void> {
  if (!rows.length) return;
  await ensureTable();
  await pool.query(`INSERT INTO ${MATRIKS_TABLE} (${COLS}) VALUES ?`, [rows.map((r) => values(r, by))]);
}

/** Tambah satu poin dari tabel isian, mengembalikan id-nya. */
export async function createOneMatriks(row: MatriksInput, by: string): Promise<number> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${MATRIKS_TABLE} (${COLS}) VALUES (?)`, [values(row, by)]);
  return res.insertId;
}

/** Nomor urut berikutnya untuk divisi di bulan itu. */
export async function nextUrutan(bulan: string, divisi: Divisi): Promise<number> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT COALESCE(MAX(urutan), 0) + 1 AS n FROM ${MATRIKS_TABLE} WHERE bulan = ? AND divisi = ?`, [bulan, divisi]);
  return Number(rows[0].n);
}

/** Salin poin matriks & norm dari bulan `from` ke bulan `to` (result/argument/koreksi dikosongkan). Mengembalikan jumlah baris. */
export async function copyMonth(from: string, to: string, divisi: Divisi, by: string): Promise<number> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO ${MATRIKS_TABLE} (bulan, divisi, urutan, matriks, norm, diubah_oleh)
     SELECT ?, divisi, urutan, matriks, norm, ? FROM ${MATRIKS_TABLE} WHERE bulan = ? AND divisi = ? ORDER BY urutan, id`,
    [to, by, from, divisi],
  );
  return res.affectedRows;
}

/** false bila data sudah dihapus orang lain. */
export async function updateMatriks(id: number, input: MatriksInput, by: string): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE ${MATRIKS_TABLE} SET ${COLS.split(', ').map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...values(input, by), id],
  );
  return res.affectedRows > 0;
}

export async function deleteMatriks(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${MATRIKS_TABLE} WHERE id = ?`, [id]);
}

/** Impor ulang satu divisi: matriks divisi itu di bulan itu diganti hasil impor. */
export async function replaceDivisi(bulan: string, divisi: Divisi, rows: MatriksInput[], by: string): Promise<void> {
  await ensureTable();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(`DELETE FROM ${MATRIKS_TABLE} WHERE bulan = ? AND divisi = ?`, [bulan, divisi]);
    if (rows.length) await conn.query(`INSERT INTO ${MATRIKS_TABLE} (${COLS}) VALUES ?`, [rows.map((r) => values(r, by))]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
