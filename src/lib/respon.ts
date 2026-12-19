// Penyimpanan monitoring respon: satu baris per respon customer yang ditangani CS.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { monthRange } from './promoForm';
import { ChatCategory, isChatCategory, isResponProduct, ResponProduct, ResponRecord } from './responForm';

export const RESPON_TABLE = 'crm_monitoring_respon';

const tableReady = globalThis as unknown as { crmResponTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmResponTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${RESPON_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         cs VARCHAR(100) NOT NULL COMMENT 'nama CS',
         nama VARCHAR(150) NOT NULL COMMENT 'nama customer',
         nomor VARCHAR(30) NOT NULL DEFAULT '' COMMENT 'nomor customer',
         produk VARCHAR(20) NOT NULL,
         kategori VARCHAR(20) NOT NULL COMMENT 'First Contact / Discussion / Negotiation',
         kendala VARCHAR(1000) NOT NULL DEFAULT '',
         aksi VARCHAR(200) NOT NULL DEFAULT '' COMMENT 'rekomendasi aksi',
         autotext VARCHAR(500) NOT NULL DEFAULT '',
         ditagih TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'ceklist tagih hasil',
         hasil VARCHAR(500) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         KEY idx_${RESPON_TABLE}_tanggal (tanggal),
         KEY idx_${RESPON_TABLE}_nomor (nomor)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmResponTable = undefined;
      throw err;
    });
  return tableReady.crmResponTable;
}

/** Semua data satu bulan ("YYYY-MM"). */
export function listMonth(month: string): Promise<ResponRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua respon pada rentang tanggal from..to (inklusif, "YYYY-MM-DD"), urut tanggal, CS, lalu urutan input. */
export async function listRange(from: string, to: string): Promise<ResponRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, tanggal, cs, nama, nomor, produk, kategori, kendala, aksi, autotext, ditagih, hasil, diubah_oleh, diubah_pada
       FROM ${RESPON_TABLE}
      WHERE tanggal BETWEEN ? AND ?
      ORDER BY tanggal, cs, id`,
    [from, to],
  );
  return rows
    .filter((row) => isChatCategory(row.kategori) && isResponProduct(row.produk))
    .map((row) => ({
      id: row.id,
      tanggal: row.tanggal,
      cs: row.cs,
      nama: row.nama,
      nomor: row.nomor,
      produk: row.produk,
      kategori: row.kategori,
      kendala: row.kendala,
      aksi: row.aksi,
      autotext: row.autotext,
      ditagih: Boolean(row.ditagih),
      hasil: row.hasil,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Nama CS & rekomendasi aksi yang pernah diisi, untuk saran di form. */
export async function listSuggestions(): Promise<{ cs: string[]; aksi: string[] }> {
  await ensureTable();
  const [cs] = await pool.query<RowDataPacket[]>(`SELECT DISTINCT cs FROM ${RESPON_TABLE} ORDER BY cs`);
  const [aksi] = await pool.query<RowDataPacket[]>(`SELECT DISTINCT aksi FROM ${RESPON_TABLE} WHERE aksi <> '' ORDER BY aksi LIMIT 50`);
  return { cs: cs.map((r) => r.cs), aksi: aksi.map((r) => r.aksi) };
}

export interface ResponInput {
  tanggal: string;
  cs: string;
  nama: string;
  nomor: string;
  produk: ResponProduct;
  kategori: ChatCategory;
  kendala: string;
  aksi: string;
  autotext: string;
  ditagih: boolean;
  hasil: string;
}

const SETTERS = 'tanggal = ?, cs = ?, nama = ?, nomor = ?, produk = ?, kategori = ?, kendala = ?, aksi = ?, autotext = ?, ditagih = ?, hasil = ?, diubah_oleh = ?';

function setterArgs(input: ResponInput, by: string): unknown[] {
  return [input.tanggal, input.cs, input.nama, input.nomor, input.produk, input.kategori, input.kendala, input.aksi, input.autotext, input.ditagih ? 1 : 0, input.hasil, by];
}

export async function createRespon(input: ResponInput, by: string): Promise<number> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${RESPON_TABLE} SET ${SETTERS}`, setterArgs(input, by));
  return res.insertId;
}

/** false bila data sudah dihapus orang lain. */
export async function updateRespon(id: number, input: ResponInput, by: string): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`UPDATE ${RESPON_TABLE} SET ${SETTERS} WHERE id = ?`, [...setterArgs(input, by), id]);
  return res.affectedRows > 0;
}

/** Rekomendasi aksi yang tersimpan (diisi koor / SPV), agar tidak terhapus saat CS mengubah respon. */
export async function getAksi(id: number): Promise<string> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT aksi FROM ${RESPON_TABLE} WHERE id = ?`, [id]);
  return rows[0]?.aksi ?? '';
}

/** Centang / batal centang "tagih hasil" langsung dari tabel. */
export async function setDitagih(id: number, ditagih: boolean, by: string): Promise<void> {
  await ensureTable();
  await pool.query(`UPDATE ${RESPON_TABLE} SET ditagih = ?, diubah_oleh = ? WHERE id = ?`, [ditagih ? 1 : 0, by, id]);
}

export async function deleteRespon(id: number): Promise<void> {
  await ensureTable();
  await pool.query(`DELETE FROM ${RESPON_TABLE} WHERE id = ?`, [id]);
}
