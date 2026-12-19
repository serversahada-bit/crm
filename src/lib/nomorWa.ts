// Penyimpanan status harian nomor WA CRM: satu baris per tanggal per nomor.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { pool } from './db';
import { isNomorProduct, isNomorStatus, NomorInput, NomorRecord } from './nomorWaForm';
import { monthRange } from './promoForm';

export const NOMOR_TABLE = 'crm_status_nomor';

const tableReady = globalThis as unknown as { crmNomorTable?: Promise<void> };

function ensureTable(): Promise<void> {
  tableReady.crmNomorTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${NOMOR_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         tanggal DATE NOT NULL,
         nomor VARCHAR(20) NOT NULL COMMENT 'nomor WA CRM, format 62...',
         cs VARCHAR(100) NOT NULL DEFAULT '' COMMENT 'CS pemegang nomor',
         status VARCHAR(15) NOT NULL COMMENT 'Aktif / Dibatasi / Terblokir / Permanen / Resting',
         metode VARCHAR(50) NOT NULL DEFAULT '',
         jenis_data VARCHAR(100) NOT NULL DEFAULT '',
         produk VARCHAR(20) NOT NULL,
         jumlah VARCHAR(100) NOT NULL DEFAULT '' COMMENT 'jumlah data / keterangan jumlah',
         catatan VARCHAR(300) NOT NULL DEFAULT '',
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
         UNIQUE KEY uq_${NOMOR_TABLE} (tanggal, nomor),
         KEY idx_${NOMOR_TABLE}_nomor (nomor)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      tableReady.crmNomorTable = undefined;
      throw err;
    });
  return tableReady.crmNomorTable;
}

const COLUMNS = 'id, tanggal, nomor, cs, status, metode, jenis_data, produk, jumlah, catatan, diubah_oleh, diubah_pada';

function toRecords(rows: RowDataPacket[]): NomorRecord[] {
  return rows
    .filter((row) => isNomorStatus(row.status) && isNomorProduct(row.produk))
    .map((row) => ({
      id: row.id,
      tanggal: row.tanggal,
      nomor: row.nomor,
      cs: row.cs,
      status: row.status,
      metode: row.metode,
      jenisData: row.jenis_data,
      produk: row.produk,
      jumlah: row.jumlah,
      catatan: row.catatan,
      by: row.diubah_oleh ?? '',
      at: row.diubah_pada,
    }));
}

/** Semua data satu bulan ("YYYY-MM"). */
export function listMonth(month: string): Promise<NomorRecord[]> {
  return listRange(...monthRange(month));
}

/** Semua status pada rentang tanggal from..to (inklusif, "YYYY-MM-DD"), urut tanggal, CS, lalu nomor. */
export async function listRange(from: string, to: string): Promise<NomorRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM ${NOMOR_TABLE} WHERE tanggal BETWEEN ? AND ? ORDER BY tanggal, cs, nomor`, [from, to]);
  return toRecords(rows);
}

/** Catatan terakhir setiap nomor (status terbaru), untuk ringkasan & isian awal update harian. */
export async function listLatest(): Promise<NomorRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${COLUMNS.split(', ').map((c) => `t.${c}`).join(', ')} FROM ${NOMOR_TABLE} t
       JOIN (SELECT nomor, MAX(tanggal) AS tanggal FROM ${NOMOR_TABLE} GROUP BY nomor) last ON last.nomor = t.nomor AND last.tanggal = t.tanggal
      ORDER BY t.cs, t.tanggal DESC, t.nomor`,
  );
  return toRecords(rows);
}

export async function findDay(tanggal: string): Promise<NomorRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT ${COLUMNS} FROM ${NOMOR_TABLE} WHERE tanggal = ? ORDER BY cs, nomor`, [tanggal]);
  return toRecords(rows);
}

const UPSERT_SQL = `INSERT INTO ${NOMOR_TABLE} (tanggal, nomor, cs, status, metode, jenis_data, produk, jumlah, catatan, diubah_oleh) VALUES ?
  ON DUPLICATE KEY UPDATE cs = VALUES(cs), status = VALUES(status), metode = VALUES(metode), jenis_data = VALUES(jenis_data),
    produk = VALUES(produk), jumlah = VALUES(jumlah), catatan = VALUES(catatan), diubah_oleh = VALUES(diubah_oleh)`;

const rowValues = (r: NomorInput, by: string) => [r.tanggal, r.nomor, r.cs, r.status, r.metode, r.jenisData, r.produk, r.jumlah, r.catatan, by];

/** Simpan banyak baris sekaligus; tanggal + nomor yang sudah ada ditimpa. */
export async function upsertRows(rows: NomorInput[], by: string): Promise<void> {
  if (!rows.length) return;
  await ensureTable();
  await pool.query(UPSERT_SQL, [rows.map((r) => rowValues(r, by))]);
}

/** Ganti isi satu tanggal: nomor yang tidak ada di `rows` dihapus dari tanggal itu, sisanya disimpan. */
export async function replaceDay(tanggal: string, rows: NomorInput[], by: string): Promise<void> {
  await ensureTable();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const keep = rows.map((r) => r.nomor);
    if (keep.length) await conn.query(`DELETE FROM ${NOMOR_TABLE} WHERE tanggal = ? AND nomor NOT IN (?)`, [tanggal, keep]);
    else await conn.query(`DELETE FROM ${NOMOR_TABLE} WHERE tanggal = ?`, [tanggal]);
    if (rows.length) await conn.query(UPSERT_SQL, [rows.map((r) => rowValues({ ...r, tanggal }, by))]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

const isDup = (err: unknown) => (err as { code?: string })?.code === 'ER_DUP_ENTRY';

/** Tambah satu baris dari tabel isian; 'duplikat' bila tanggal + nomor sudah ada. */
export async function insertNomor(r: NomorInput, by: string): Promise<number | 'duplikat'> {
  await ensureTable();
  try {
    const [res] = await pool.query<ResultSetHeader>(
      `INSERT INTO ${NOMOR_TABLE} (tanggal, nomor, cs, status, metode, jenis_data, produk, jumlah, catatan, diubah_oleh) VALUES (?)`,
      [rowValues(r, by)],
    );
    return res.insertId;
  } catch (err) {
    if (isDup(err)) return 'duplikat';
    throw err;
  }
}

/** Ubah satu baris (termasuk pindah tanggal / nomor). */
export async function updateNomor(id: number, r: NomorInput, by: string): Promise<'ok' | 'duplikat' | 'hilang'> {
  await ensureTable();
  try {
    const [res] = await pool.query<ResultSetHeader>(
      `UPDATE ${NOMOR_TABLE} SET tanggal = ?, nomor = ?, cs = ?, status = ?, metode = ?, jenis_data = ?, produk = ?, jumlah = ?, catatan = ?, diubah_oleh = ? WHERE id = ?`,
      [...rowValues(r, by), id],
    );
    return res.affectedRows > 0 ? 'ok' : 'hilang';
  } catch (err) {
    if (isDup(err)) return 'duplikat';
    throw err;
  }
}

export async function deleteNomorRow(id: number): Promise<boolean> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(`DELETE FROM ${NOMOR_TABLE} WHERE id = ?`, [id]);
  return res.affectedRows > 0;
}
