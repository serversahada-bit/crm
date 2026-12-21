// Pengaturan aplikasi (kunci -> nilai) di database: default untuk semua user dan pilihan per user.
// Dipakai untuk mode input tabel (Excel / Form).
import type { RowDataPacket } from 'mysql2';
import { nowWib, pool } from './db';

const TABLE = 'crm_pengaturan';
const ready = globalThis as unknown as { crmSettingsTable?: Promise<void> };

function ensureTable(): Promise<void> {
  ready.crmSettingsTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${TABLE} (
         kunci VARCHAR(80) PRIMARY KEY COMMENT 'mis. mode_input (default semua user) atau mode_input@<id user>',
         nilai VARCHAR(500) NOT NULL,
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NULL
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      ready.crmSettingsTable = undefined;
      throw err;
    });
  return ready.crmSettingsTable;
}

async function getSettings(keys: string[]): Promise<Map<string, string>> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT kunci, nilai FROM ${TABLE} WHERE kunci IN (?)`, [keys]);
  return new Map(rows.map((r) => [String(r.kunci), String(r.nilai)]));
}

async function setSetting(key: string, value: string | null, by: string): Promise<void> {
  await ensureTable();
  if (value === null) {
    await pool.query(`DELETE FROM ${TABLE} WHERE kunci = ?`, [key]);
    return;
  }
  await pool.query(
    `INSERT INTO ${TABLE} (kunci, nilai, diubah_oleh, diubah_pada) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE nilai = VALUES(nilai), diubah_oleh = VALUES(diubah_oleh), diubah_pada = VALUES(diubah_pada)`,
    [key, value, by, nowWib()],
  );
}

// ---------- mode input tabel ----------

export type InputMode = 'excel' | 'crud';
export const isInputMode = (v: unknown): v is InputMode => v === 'excel' || v === 'crud';
export const INPUT_MODE_LABEL: Record<InputMode, string> = { excel: 'Excel (ketik langsung di tabel)', crud: 'Form (tombol Tambah / Edit / Hapus)' };

const DEFAULT_KEY = 'mode_input';
const userKey = (userId: number) => `mode_input@${userId}`;

export interface InputModeState {
  mode: InputMode; // yang berlaku untuk user ini
  userMode: InputMode | null; // pilihan user sendiri (null = ikut default)
  defaultMode: InputMode; // default dari admin untuk semua user
}

/** Mode input yang berlaku: pilihan user sendiri, atau default dari admin, atau Excel. */
export async function inputModeFor(userId: number): Promise<InputModeState> {
  const s = await getSettings([DEFAULT_KEY, userKey(userId)]);
  const def = s.get(DEFAULT_KEY);
  const mine = s.get(userKey(userId));
  const defaultMode: InputMode = isInputMode(def) ? def : 'excel';
  const userMode = isInputMode(mine) ? mine : null;
  return { mode: userMode ?? defaultMode, userMode, defaultMode };
}

/** Mode khusus satu user (diatur Super Admin); null = ikut default. */
export const saveUserInputMode = (userId: number, mode: InputMode | null, by: string) => setSetting(userKey(userId), mode, by);

/** Default mode untuk semua user (Super Admin). */
export const saveDefaultInputMode = (mode: InputMode, by: string) => setSetting(DEFAULT_KEY, mode, by);

/** Mode pilihan tiap user yang diatur khusus (id user -> mode); user yang tidak ada di sini ikut default. */
export async function userInputModes(): Promise<Map<number, InputMode>> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT kunci, nilai FROM ${TABLE} WHERE kunci LIKE 'mode\\_input@%'`);
  const out = new Map<number, InputMode>();
  for (const r of rows) {
    const id = Number(String(r.kunci).split('@')[1]);
    if (Number.isInteger(id) && isInputMode(r.nilai)) out.set(id, r.nilai);
  }
  return out;
}
