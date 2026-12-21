// Migrasi sekali jalan: kolom waktu yang dulu diisi otomatis oleh MySQL (jam server = UTC) digeser +7 jam ke WIB.
// Sejak versi ini koneksi database memakai WIB (lihat DB_WIB di db.ts), jadi data lama perlu disamakan.
// Dijalankan saat server produksi menyala (instrumentation.ts). Kunci di crm_pengaturan mencegah berjalan dua kali,
// termasuk bila ada beberapa proses server sekaligus. Kolom yang sejak awal diisi kode dengan nowWib() tidak diubah.
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { DB_WIB, nowWib, pool } from './db';

const MARKER = 'migrasi_waktu_wib';

/** tabel -> kolom waktu yang selama ini terisi UTC (DEFAULT / ON UPDATE CURRENT_TIMESTAMP / NOW()). */
const UTC_COLUMNS: Record<string, string[]> = {
  crm_biaya_harian: ['diubah_pada'],
  crm_biaya_lain: ['dicatat_pada'],
  crm_daily_activity: ['diubah_pada'],
  crm_jadwal_blasting: ['diubah_pada'],
  crm_jadwal_promo: ['diubah_pada'],
  crm_kampanye: ['dibuat_pada'],
  crm_matriks_kpi: ['diubah_pada'],
  crm_monitoring_respon: ['diubah_pada'],
  crm_performa_blast: ['diubah_pada'],
  crm_pertumbuhan_tim: ['diubah_pada'],
  crm_progres_cs: ['diubah_pada'],
  crm_promo_harian: ['diubah_pada'],
  crm_retur_sumber: ['dibuat_pada'],
  crm_status_nomor: ['diubah_pada'],
  crm_tim: ['created_at'],
  crm_tugas_harian: ['dibuat_pada'],
  // updated_at ikut disebut agar ON UPDATE CURRENT_TIMESTAMP tidak menimpanya saat baris ini diubah.
  login_crm: ['created_at', 'updated_at', 'last_login'],
};

export async function migrateToWib(): Promise<void> {
  if (!DB_WIB) return;
  const [claim] = await pool.query<ResultSetHeader>(
    'INSERT IGNORE INTO crm_pengaturan (kunci, nilai, diubah_oleh, diubah_pada) VALUES (?, ?, ?, ?)',
    [MARKER, 'berjalan', 'sistem', nowWib()],
  );
  if (claim.affectedRows === 0) return; // sudah pernah (atau sedang) dijalankan

  const [cols] = await pool.query<RowDataPacket[]>(
    'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?)',
    [Object.keys(UTC_COLUMNS)],
  );
  const have = new Set(cols.map((r) => `${r.t}.${r.c}`));
  const conn = await pool.getConnection();
  const done: string[] = [];
  try {
    await conn.beginTransaction();
    for (const [table, columns] of Object.entries(UTC_COLUMNS)) {
      const present = columns.filter((c) => have.has(`${table}.${c}`));
      if (!present.length) continue;
      await conn.query(`UPDATE \`${table}\` SET ${present.map((c) => `\`${c}\` = \`${c}\` + INTERVAL 7 HOUR`).join(', ')}`);
      done.push(table);
    }
    await conn.query('UPDATE crm_pengaturan SET nilai = ?, diubah_pada = ? WHERE kunci = ?', [`selesai (${done.length} tabel)`, nowWib(), MARKER]);
    await conn.commit();
    console.log(`[crm] Kolom waktu ${done.length} tabel digeser ke WIB.`);
  } catch (err) {
    await conn.rollback().catch(() => {});
    await pool.query('DELETE FROM crm_pengaturan WHERE kunci = ?', [MARKER]).catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}
