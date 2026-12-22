// Catatan per customer (no. HP) dari CS / admin, mis. "minta dikirim tiap tanggal 5", "alergi laktosa, tawarkan Etacefit".
// Customer yang punya catatan diberi warna nama berbeda di Data Customer & Top Customer supaya tim sadar ada catatan.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';

export const NOTE_TABLE = 'crm_customer_catatan';
export const NOTE_MAX_LENGTH = 1000;

export interface CustomerNote {
  id: number;
  phone: string;
  isi: string;
  by: string; // username pembuat
  byName: string; // nama pembuat saat menulis
  at: string; // "YYYY-MM-DD HH:MM:SS" WIB
}

export interface NoteSummary {
  count: number;
  last: string; // isi catatan terbaru
  lastAt: string;
}

const ready = globalThis as unknown as { crmNoteTable?: Promise<void> };

function ensureTable(): Promise<void> {
  ready.crmNoteTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${NOTE_TABLE} (
         id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
         hp VARCHAR(20) NOT NULL,
         isi VARCHAR(${NOTE_MAX_LENGTH}) NOT NULL,
         dibuat_oleh VARCHAR(50) NOT NULL DEFAULT '',
         nama_pembuat VARCHAR(100) NOT NULL DEFAULT '',
         dibuat_pada DATETIME NOT NULL,
         KEY idx_hp (hp)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      ready.crmNoteTable = undefined;
      throw err;
    });
  return ready.crmNoteTable;
}

const toNote = (r: RowDataPacket): CustomerNote => ({
  id: Number(r.id),
  phone: String(r.hp),
  isi: String(r.isi),
  by: String(r.dibuat_oleh ?? ''),
  byName: String(r.nama_pembuat ?? ''),
  at: String(r.dibuat_pada),
});

/** Catatan satu customer, terbaru di atas. */
export async function listNotes(phone: string): Promise<CustomerNote[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, hp, isi, dibuat_oleh, nama_pembuat, dibuat_pada FROM ${NOTE_TABLE} WHERE hp = ? ORDER BY dibuat_pada DESC, id DESC`,
    [phone],
  );
  return rows.map(toNote);
}

/** Ringkasan catatan semua customer (jumlah + catatan terbaru) untuk penanda di daftar customer. */
export async function noteSummaries(): Promise<Map<string, NoteSummary>> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT hp, isi, dibuat_pada FROM ${NOTE_TABLE} ORDER BY dibuat_pada, id`);
  const map = new Map<string, NoteSummary>();
  for (const r of rows) {
    const phone = String(r.hp);
    const cur = map.get(phone);
    // Urut naik, jadi baris terakhir per no. HP = catatan terbaru.
    map.set(phone, { count: (cur?.count ?? 0) + 1, last: String(r.isi), lastAt: String(r.dibuat_pada) });
  }
  return map;
}

export async function addNote(phone: string, isi: string, by: string, byName: string): Promise<void> {
  await ensureTable();
  await pool.query(`INSERT INTO ${NOTE_TABLE} (hp, isi, dibuat_oleh, nama_pembuat, dibuat_pada) VALUES (?, ?, ?, ?, ?)`, [
    phone,
    isi.slice(0, NOTE_MAX_LENGTH),
    by,
    byName,
    nowWib(),
  ]);
}

export async function findNote(id: number): Promise<CustomerNote | null> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT id, hp, isi, dibuat_oleh, nama_pembuat, dibuat_pada FROM ${NOTE_TABLE} WHERE id = ?`, [id]);
  return rows[0] ? toNote(rows[0]) : null;
}

export async function deleteNote(id: number): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`DELETE FROM ${NOTE_TABLE} WHERE id = ?`, [id]);
  return res.affectedRows > 0;
}
