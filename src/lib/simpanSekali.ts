// Simpan baris baru "sekali saja" walau permintaannya terkirim lebih dari sekali.
// Browser memberi tiket unik untuk tiap baris baru dan otomatis mengirim ulang bila koneksi putus (lihat lib/retry.ts).
// Bila kiriman pertama sebenarnya sudah tersimpan, kiriman ulang dengan tiket yang sama tidak membuat baris dobel:
// baris yang sudah ada dipakai dan isinya diperbarui.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';

const TABLE = 'crm_simpan_token';
const TOKEN_RE = /^[A-Za-z0-9-]{8,64}$/;
const ready = globalThis as unknown as { crmSaveTokenTable?: Promise<void> };

function ensureTable(): Promise<void> {
  ready.crmSaveTokenTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${TABLE} (
         token VARCHAR(64) PRIMARY KEY COMMENT 'tiket baris baru dari browser',
         row_id INT NULL COMMENT 'id baris yang dibuat; NULL = masih disimpan',
         dibuat DATETIME NOT NULL,
         KEY idx_${TABLE}_dibuat (dibuat)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      ready.crmSaveTokenTable = undefined;
      throw err;
    });
  return ready.crmSaveTokenTable;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Buat baris baru lewat `create` (mengembalikan id baru, atau nilai lain seperti 'duplikat' bila gagal validasi).
 * Tiket yang sama sudah pernah tersimpan: `update(id)` dijalankan pada baris itu dan id-nya dikembalikan.
 * Tanpa tiket yang valid: langsung `create` (perilaku lama).
 */
export async function saveOnce<T>(token: unknown, create: () => Promise<T>, update?: (id: number) => Promise<unknown>): Promise<T | number> {
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return create();
  await ensureTable();
  const [claim] = await pool.query<ResultSetHeader>(`INSERT IGNORE INTO ${TABLE} (token, dibuat) VALUES (?, ?)`, [token, nowWib()]);
  if (claim.affectedRows === 0) {
    // Kiriman ulang: tunggu kiriman pertama selesai (maks ±15 detik), lalu pakai barisnya.
    for (let i = 0; i < 30; i++) {
      const [rows] = await pool.query<RowDataPacket[]>(`SELECT row_id FROM ${TABLE} WHERE token = ?`, [token]);
      if (!rows.length) return saveOnce(token, create, update); // kiriman pertama gagal & tiketnya dilepas
      const id = Number(rows[0].row_id);
      if (id > 0) {
        if (update) await update(id);
        return id;
      }
      await sleep(500);
    }
    throw new Error('Penyimpanan sebelumnya belum selesai.');
  }
  try {
    const result = await create();
    if (typeof result === 'number' && result > 0) await pool.query(`UPDATE ${TABLE} SET row_id = ? WHERE token = ?`, [result, token]);
    else await pool.query(`DELETE FROM ${TABLE} WHERE token = ?`, [token]); // tidak jadi dibuat (mis. duplikat)
    // Bersihkan tiket lama sesekali; tiket hanya perlu selama halaman masih terbuka.
    if (Math.random() < 0.05) await pool.query(`DELETE FROM ${TABLE} WHERE dibuat < ?`, [nowWib().slice(0, 10)]).catch(() => {});
    return result;
  } catch (err) {
    await pool.query(`DELETE FROM ${TABLE} WHERE token = ?`, [token]).catch(() => {});
    throw err;
  }
}
