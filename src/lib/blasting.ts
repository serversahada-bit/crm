// Penyimpanan jadwal blasting: satu baris per kegiatan blast (satu CS boleh blast berkali-kali per hari).
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { monthRange } from './promoForm';
import { BlastProduct, BlastRecord, BlastType, isBlastProduct, isBlastType } from './blastingForm';

export const BLAST_TABLE = 'crm_jadwal_blasting';

const tableReady = globalThis as unknown as { crmBlastTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmBlastTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${BLAST_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         cs VARCHAR(100) NOT NULL COMMENT 'nama CS',
         tipe VARCHAR(20) NOT NULL COMMENT 'Promo / Last Call / Pain Point / Ritme',
         ritme VARCHAR(50) NOT NULL DEFAULT '',
         produk VARCHAR(20) NOT NULL,
         data_blast VARCHAR(200) NOT NULL DEFAULT '' COMMENT 'segmen data, mis. RO 1 UP SEPT',
         mulai TIME NULL,
         selesai TIME NULL,
         jumlah_data INT NOT NULL DEFAULT 0,
         terblast INT NOT NULL DEFAULT 0,
         nomor_wa VARCHAR(50) NOT NULL DEFAULT '',
         feedback VARCHAR(500) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         KEY idx_${BLAST_TABLE}_tanggal (tanggal)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmBlastTable = undefined;
      throw err;
    });
  return tableReady.crmBlastTable;
}

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '');

/** Semua data satu bulan ("YYYY-MM"). */
export function listMonth(month: string): Promise<BlastRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua blasting pada rentang tanggal from..to (inklusif, "YYYY-MM-DD"), urut tanggal, CS, lalu jam mulai. */
export async function listRange(from: string, to: string): Promise<BlastRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, cs, tipe, ritme, produk, data_blast, mulai, selesai, jumlah_data, terblast, nomor_wa, feedback, diubah_oleh, diubah_pada
       FROM ${BLAST_TABLE}
      WHERE tanggal BETWEEN ? AND ?
      ORDER BY tanggal, cs, mulai IS NULL, mulai, id`,
    [from, to],
  );
  return rows
    .filter((row) => isBlastType(row.tipe) && isBlastProduct(row.produk))
    .map((row) => ({
      id: row.id,
      tanggal: row.tanggal,
      cs: row.cs,
      tipe: row.tipe,
      ritme: row.ritme,
      produk: row.produk,
      data: row.data_blast,
      mulai: hhmm(row.mulai),
      selesai: hhmm(row.selesai),
      jumlah: Number(row.jumlah_data),
      terblast: Number(row.terblast),
      nomorWa: row.nomor_wa,
      feedback: row.feedback,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Nama CS dan nomor WA yang pernah diisi, untuk saran di form. */
export async function listSuggestions(): Promise<{ cs: string[]; nomorWa: string[] }> {
  await ensureTable();
  const [cs] = await pool.query<RowDataPacket[]>(`SELECT DISTINCT cs FROM ${BLAST_TABLE} ORDER BY cs`);
  const [wa] = await pool.query<RowDataPacket[]>(`SELECT DISTINCT nomor_wa FROM ${BLAST_TABLE} WHERE nomor_wa <> '' ORDER BY nomor_wa`);
  return { cs: cs.map((r) => r.cs), nomorWa: wa.map((r) => r.nomor_wa) };
}

export interface BlastInput {
  tanggal: string;
  cs: string;
  tipe: BlastType;
  ritme: string;
  produk: BlastProduct;
  data: string;
  mulai: string;
  selesai: string;
  jumlah: number;
  terblast: number;
  nomorWa: string;
  feedback: string;
}

const SETTERS =
  'tanggal = ?, cs = ?, tipe = ?, ritme = ?, produk = ?, data_blast = ?, mulai = ?, selesai = ?, jumlah_data = ?, terblast = ?, nomor_wa = ?, feedback = ?, diubah_oleh = ?';

function setterArgs(input: BlastInput, by: string): unknown[] {
  return [
    input.tanggal,
    input.cs,
    input.tipe,
    input.ritme,
    input.produk,
    input.data,
    input.mulai || null,
    input.selesai || null,
    input.jumlah,
    input.terblast,
    input.nomorWa,
    input.feedback,
    by,
  ];
}

export async function createBlast(input: BlastInput, by: string): Promise<number> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${BLAST_TABLE} SET ${SETTERS}`, setterArgs(input, by));
  return res.insertId;
}

/** false bila data sudah dihapus orang lain. */
export async function updateBlast(id: number, input: BlastInput, by: string): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`UPDATE ${BLAST_TABLE} SET ${SETTERS} WHERE id = ?`, [...setterArgs(input, by), id]);
  return res.affectedRows > 0;
}

export async function deleteBlast(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${BLAST_TABLE} WHERE id = ?`, [id]);
}
