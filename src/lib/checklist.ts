// Lembar kerja harian per orang: daftar tugas rutin (diatur admin) yang tinggal dicentang tiap hari.
// Aktivitas di luar tugas rutin tetap dicatat di crm_daily_activity (aktivitas.ts).
import type { RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';

export const TASK_TABLE = 'crm_tugas_harian';
export const CHECK_TABLE = 'crm_tugas_harian_cek';

/** Nilai `nama` untuk tugas yang berlaku bagi semua orang. */
export const EVERYONE = '';

export interface DailyTask {
  id: number;
  nama: string; // EVERYONE = semua orang, selain itu nama orang (huruf besar, sama dengan Daily Activity)
  tugas: string;
}

export interface TaskCheck {
  taskId: number;
  nama: string;
  at: string; // waktu dicentang
  by: string;
}

const tablesReady = globalThis as unknown as { crmTugasHarianTables?: Promise<void> };

function ensureTables(): Promise<void> {
  tablesReady.crmTugasHarianTables ??= Promise.all([
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${TASK_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         nama VARCHAR(100) NOT NULL DEFAULT '' COMMENT 'kosong = berlaku untuk semua orang',
         tugas VARCHAR(300) NOT NULL,
         aktif TINYINT(1) NOT NULL DEFAULT 1,
         dibuat_oleh VARCHAR(50) NULL,
         dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${CHECK_TABLE} (
         tanggal DATE NOT NULL,
         tugas_id INT NOT NULL,
         nama VARCHAR(100) NOT NULL,
         dicentang_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         dicentang_oleh VARCHAR(50) NULL,
         PRIMARY KEY (tanggal, tugas_id, nama)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
  ])
    .then(() => undefined)
    .catch((err) => {
      tablesReady.crmTugasHarianTables = undefined;
      throw err;
    });
  return tablesReady.crmTugasHarianTables;
}

/** Tugas rutin yang masih aktif, urut dibuat. */
export async function listTasks(): Promise<DailyTask[]> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT id, nama, tugas FROM ${TASK_TABLE} WHERE aktif = 1 ORDER BY id`);
  return rows.map((r) => ({ id: r.id, nama: r.nama, tugas: r.tugas }));
}

export async function addTask(nama: string, tugas: string, by: string): Promise<void> {
  await ensureTables();
  await pool.query(`INSERT INTO ${TASK_TABLE} (nama, tugas, dibuat_oleh) VALUES (?, ?, ?)`, [nama, tugas, by]);
}

/** Tugas dinonaktifkan (bukan dihapus) agar centang di hari-hari sebelumnya tetap tercatat. */
export async function removeTask(id: number): Promise<void> {
  await ensureTables();
  await pool.query(`UPDATE ${TASK_TABLE} SET aktif = 0 WHERE id = ?`, [id]);
}

export async function listChecks(tanggal: string): Promise<TaskCheck[]> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT tugas_id, nama, dicentang_pada, dicentang_oleh FROM ${CHECK_TABLE} WHERE tanggal = ?`,
    [tanggal],
  );
  return rows.map((r) => ({ taskId: r.tugas_id, nama: r.nama, at: r.dicentang_pada, by: r.dicentang_oleh ?? '' }));
}

export async function setCheck(tanggal: string, taskId: number, nama: string, done: boolean, by: string): Promise<void> {
  await ensureTables();
  if (done) {
    await pool.query(`INSERT IGNORE INTO ${CHECK_TABLE} (tanggal, tugas_id, nama, dicentang_pada, dicentang_oleh) VALUES (?, ?, ?, ?, ?)`, [
      tanggal,
      taskId,
      nama,
      nowWib(),
      by,
    ]);
  } else {
    await pool.query(`DELETE FROM ${CHECK_TABLE} WHERE tanggal = ? AND tugas_id = ? AND nama = ?`, [tanggal, taskId, nama]);
  }
}

/** Tugas yang berlaku untuk satu orang: tugas semua orang + tugas khusus orang itu. */
export function tasksFor(tasks: DailyTask[], nama: string): DailyTask[] {
  return tasks.filter((t) => t.nama === EVERYONE || t.nama === nama);
}
