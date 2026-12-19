// Penyimpanan daily activity: satu baris per aktivitas satu orang pada satu tanggal.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { AktivitasInput, AktivitasRecord, isAktivitasStatus } from './aktivitasForm';
import { monthRange } from './promoForm';

export const AKTIVITAS_TABLE = 'crm_daily_activity';

const tableReady = globalThis as unknown as { crmAktivitasTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmAktivitasTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${AKTIVITAS_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         nama VARCHAR(100) NOT NULL,
         posisi VARCHAR(50) NOT NULL DEFAULT '',
         aktivitas VARCHAR(500) NOT NULL,
         status VARCHAR(20) NOT NULL COMMENT 'Done / Daily / In-progress / Follow up / Hold',
         mulai TIME NULL,
         selesai TIME NULL,
         remarks VARCHAR(1000) NOT NULL DEFAULT '' COMMENT 'link hasil pekerjaan / catatan',
         feedback VARCHAR(500) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         KEY idx_${AKTIVITAS_TABLE}_tanggal (tanggal, nama)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmAktivitasTable = undefined;
      throw err;
    });
  return tableReady.crmAktivitasTable;
}

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '');

/** Semua data satu bulan ("YYYY-MM"). */
export function listMonth(month: string): Promise<AktivitasRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua aktivitas pada rentang tanggal from..to (inklusif), urut tanggal, nama, lalu jam mulai. */
export async function listRange(from: string, to: string): Promise<AktivitasRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, nama, posisi, aktivitas, status, mulai, selesai, remarks, feedback, diubah_oleh, diubah_pada
       FROM ${AKTIVITAS_TABLE} WHERE tanggal BETWEEN ? AND ?
      ORDER BY tanggal, nama, mulai IS NULL, mulai, id`,
    [from, to],
  );
  return rows
    .filter((row) => isAktivitasStatus(row.status))
    .map((row) => ({
      id: row.id,
      tanggal: row.tanggal,
      nama: row.nama,
      posisi: row.posisi,
      aktivitas: row.aktivitas,
      status: row.status,
      mulai: hhmm(row.mulai),
      selesai: hhmm(row.selesai),
      remarks: row.remarks,
      feedback: row.feedback,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Orang yang pernah mengisi (nama -> posisi terakhir), terbaru dulu, untuk saran di form & daftar "belum mengisi". */
export async function listPeople(sinceDays = 30): Promise<{ nama: string; posisi: string; terakhir: string }[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT t.nama, t.posisi, last.terakhir FROM ${AKTIVITAS_TABLE} t
       JOIN (SELECT nama, MAX(tanggal) AS terakhir, MAX(id) AS id FROM ${AKTIVITAS_TABLE}
              WHERE tanggal >= DATE_SUB(CURDATE(), INTERVAL ? DAY) GROUP BY nama) last ON last.id = t.id
      ORDER BY t.nama`,
    [sinceDays],
  );
  return rows.map((r) => ({ nama: r.nama, posisi: r.posisi, terakhir: r.terakhir }));
}

const COLS = 'tanggal, nama, posisi, aktivitas, status, mulai, selesai, remarks, feedback, diubah_oleh';
const values = (r: AktivitasInput, by: string) => [r.tanggal, r.nama, r.posisi, r.aktivitas, r.status, r.mulai || null, r.selesai || null, r.remarks, r.feedback, by];

/** Mengembalikan id baris pertama yang ditambahkan (0 bila kosong). */
export async function createAktivitas(rows: AktivitasInput[], by: string): Promise<number> {
  if (!rows.length) return 0;
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${AKTIVITAS_TABLE} (${COLS}) VALUES ?`, [rows.map((r) => values(r, by))]);
  return res.insertId;
}

/** Impor satu tanggal: aktivitas lama milik nama-nama di `rows` pada tanggal itu diganti (impor ulang tidak dobel). */
export async function replaceImported(tanggal: string, rows: AktivitasInput[], by: string): Promise<void> {
  await ensureTable();
  const names = [...new Set(rows.map((r) => r.nama))];
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (names.length) await conn.query(`DELETE FROM ${AKTIVITAS_TABLE} WHERE tanggal = ? AND nama IN (?)`, [tanggal, names]);
    if (rows.length) await conn.query(`INSERT INTO ${AKTIVITAS_TABLE} (${COLS}) VALUES ?`, [rows.map((r) => values(r, by))]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/** false bila data sudah dihapus orang lain. */
export async function updateAktivitas(id: number, input: AktivitasInput, by: string): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE ${AKTIVITAS_TABLE} SET ${COLS.split(', ').map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...values(input, by), id],
  );
  return res.affectedRows > 0;
}

export async function deleteAktivitas(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${AKTIVITAS_TABLE} WHERE id = ?`, [id]);
}
