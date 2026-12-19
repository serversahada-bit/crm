// Lembar kerja per orang: daftar tugas rutin harian / pekanan / bulanan (diatur admin) yang tinggal dicentang.
// Aktivitas di luar tugas rutin tetap dicatat di crm_daily_activity (aktivitas.ts).
import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';

export const TASK_TABLE = 'crm_tugas_harian';
export const CHECK_TABLE = 'crm_tugas_harian_cek';

export type Periode = 'harian' | 'pekanan' | 'bulanan';
export const PERIODES: { value: Periode; label: string; hint: string }[] = [
  { value: 'harian', label: 'Harian', hint: 'dicentang setiap hari' },
  { value: 'pekanan', label: 'Pekanan', hint: 'cukup sekali dalam seminggu (Senin-Minggu)' },
  { value: 'bulanan', label: 'Bulanan', hint: 'cukup sekali dalam sebulan' },
];
export const isPeriode = (v: string): v is Periode => PERIODES.some((p) => p.value === v);

export interface DailyTask {
  id: number;
  untuk: string[]; // kosong = semua orang, selain itu nama orang (huruf besar, sama dengan Daily Activity)
  tugas: string;
  periode: Periode;
}

export interface TaskCheck {
  tanggal: string; // awal periode: hari itu (harian), Senin (pekanan), tanggal 1 (bulanan)
  taskId: number;
  nama: string;
  at: string; // waktu dicentang
  by: string;
}

/** Pemisah nama di kolom `nama` (beberapa orang dalam satu tugas). */
const SEP = '|';
const encodeUntuk = (untuk: string[]) => untuk.join(SEP);
const decodeUntuk = (raw: string) => (raw ? raw.split(SEP).filter(Boolean) : []);

const tablesReady = globalThis as unknown as { crmTugasHarianTables?: Promise<void> };

async function createTables(): Promise<void> {
  await Promise.all([
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${TASK_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         nama VARCHAR(1000) NOT NULL DEFAULT '' COMMENT 'kosong = semua orang; beberapa orang dipisah |',
         tugas VARCHAR(300) NOT NULL,
         periode VARCHAR(10) NOT NULL DEFAULT 'harian' COMMENT 'harian / pekanan / bulanan',
         aktif TINYINT(1) NOT NULL DEFAULT 1,
         dibuat_oleh VARCHAR(50) NULL,
         dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
    pool.query(
      `CREATE TABLE IF NOT EXISTS ${CHECK_TABLE} (
         tanggal DATE NOT NULL COMMENT 'awal periode tugas (hari / Senin / tanggal 1)',
         tugas_id INT NOT NULL,
         nama VARCHAR(100) NOT NULL,
         dicentang_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         dicentang_oleh VARCHAR(50) NULL,
         PRIMARY KEY (tanggal, tugas_id, nama)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    ),
  ]);
  // Tabel versi lama: kolom nama hanya 100 karakter (satu orang) dan belum ada kolom periode.
  const [cols] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME AS col, CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [TASK_TABLE],
  );
  if (!cols.some((c) => c.col === 'periode')) {
    await pool.query(`ALTER TABLE ${TASK_TABLE} ADD COLUMN periode VARCHAR(10) NOT NULL DEFAULT 'harian' AFTER tugas`);
  }
  if (Number(cols.find((c) => c.col === 'nama')?.len ?? 1000) < 1000) {
    await pool.query(`ALTER TABLE ${TASK_TABLE} MODIFY nama VARCHAR(1000) NOT NULL DEFAULT ''`);
  }
}

function ensureTables(): Promise<void> {
  tablesReady.crmTugasHarianTables ??= createTables().catch((err) => {
    tablesReady.crmTugasHarianTables = undefined;
    throw err;
  });
  return tablesReady.crmTugasHarianTables;
}

const toTask = (r: RowDataPacket): DailyTask => ({
  id: r.id,
  untuk: decodeUntuk(r.nama),
  tugas: r.tugas,
  periode: isPeriode(r.periode) ? r.periode : 'harian',
});

/** Tugas rutin yang masih aktif, urut dibuat. */
export async function listTasks(): Promise<DailyTask[]> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT id, nama, tugas, periode FROM ${TASK_TABLE} WHERE aktif = 1 ORDER BY id`);
  return rows.map(toTask);
}

export async function findTask(id: number): Promise<DailyTask | null> {
  await ensureTables();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT id, nama, tugas, periode FROM ${TASK_TABLE} WHERE id = ? AND aktif = 1`, [id]);
  return rows[0] ? toTask(rows[0]) : null;
}

/** Tambah tugas rutin, mengembalikan id-nya. */
export async function addTask(untuk: string[], tugas: string, periode: Periode, by: string): Promise<number> {
  await ensureTables();
  const [res] = await pool.query<ResultSetHeader>(`INSERT INTO ${TASK_TABLE} (nama, tugas, periode, dibuat_oleh) VALUES (?, ?, ?, ?)`, [
    encodeUntuk(untuk),
    tugas,
    periode,
    by,
  ]);
  return res.insertId;
}

/** Ubah tugas. Centang yang sudah ada tetap tersimpan. false = tugas sudah dihapus. */
export async function updateTask(id: number, untuk: string[], tugas: string, periode: Periode): Promise<boolean> {
  await ensureTables();
  const [res] = await pool.query<ResultSetHeader>(
    `UPDATE ${TASK_TABLE} SET nama = ?, tugas = ?, periode = ? WHERE id = ? AND aktif = 1`,
    [encodeUntuk(untuk), tugas, periode, id],
  );
  return res.affectedRows > 0;
}

/** Tugas dinonaktifkan (bukan dihapus) agar centang di hari-hari sebelumnya tetap tercatat. */
export async function removeTask(id: number): Promise<void> {
  await ensureTables();
  await pool.query(`UPDATE ${TASK_TABLE} SET aktif = 0 WHERE id = ?`, [id]);
}

/** Awal periode yang memuat `tanggal` ("YYYY-MM-DD"): hari itu, Senin minggu itu, atau tanggal 1 bulan itu. */
export function periodStart(tanggal: string, periode: Periode): string {
  if (periode === 'bulanan') return `${tanggal.slice(0, 8)}01`;
  if (periode === 'harian') return tanggal;
  const d = new Date(`${tanggal}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Akhir periode (inklusif). */
export function periodEnd(tanggal: string, periode: Periode): string {
  const start = new Date(`${periodStart(tanggal, periode)}T00:00:00Z`);
  if (periode === 'pekanan') start.setUTCDate(start.getUTCDate() + 6);
  else if (periode === 'bulanan') start.setUTCMonth(start.getUTCMonth() + 1, 0);
  return start.toISOString().slice(0, 10);
}

/** Centang yang berlaku pada `tanggal`: centang hari itu, minggu itu, dan bulan itu. */
export async function listChecks(tanggal: string): Promise<TaskCheck[]> {
  await ensureTables();
  const keys = [...new Set(PERIODES.map((p) => periodStart(tanggal, p.value)))];
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT DATE_FORMAT(tanggal, '%Y-%m-%d') AS tanggal, tugas_id, nama, dicentang_pada, dicentang_oleh
       FROM ${CHECK_TABLE} WHERE tanggal IN (?)`,
    [keys],
  );
  return rows.map((r) => ({ tanggal: r.tanggal, taskId: r.tugas_id, nama: r.nama, at: r.dicentang_pada, by: r.dicentang_oleh ?? '' }));
}

/** Cari centang satu tugas untuk satu orang pada periode yang memuat `tanggal`. */
export function findCheck(checks: TaskCheck[], task: DailyTask, nama: string, tanggal: string): TaskCheck | undefined {
  const key = periodStart(tanggal, task.periode);
  return checks.find((c) => c.taskId === task.id && c.nama === nama && c.tanggal === key);
}

export async function setCheck(tanggal: string, task: DailyTask, nama: string, done: boolean, by: string): Promise<void> {
  await ensureTables();
  const key = periodStart(tanggal, task.periode);
  if (done) {
    await pool.query(`INSERT IGNORE INTO ${CHECK_TABLE} (tanggal, tugas_id, nama, dicentang_pada, dicentang_oleh) VALUES (?, ?, ?, ?, ?)`, [
      key,
      task.id,
      nama,
      nowWib(),
      by,
    ]);
  } else {
    await pool.query(`DELETE FROM ${CHECK_TABLE} WHERE tanggal = ? AND tugas_id = ? AND nama = ?`, [key, task.id, nama]);
  }
}

/** Tugas yang berlaku untuk satu orang: tugas semua orang + tugas yang menyebut orang itu. */
export function tasksFor(tasks: DailyTask[], nama: string): DailyTask[] {
  return tasks.filter((t) => t.untuk.length === 0 || t.untuk.includes(nama));
}
