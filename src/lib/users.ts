import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { ensureColumns, pool } from './db';

/** Nama tabel akun login CRM di database dataslu. */
export const USER_TABLE = 'login_crm';

import type { Role } from './roles';

export type { Role };

export interface UserRecord {
  id: number;
  username: string;
  nama: string;
  passwordHash: string;
  role: Role;
  namaCs: string | null;
  aktif: boolean;
  lastLogin: string | null;
  createdAt: string;
  karyawan: Karyawan;
}

/** Data karyawan (dari HR) yang ditampilkan di menu Pengguna. Semua opsional. */
export interface Karyawan {
  nip: string;
  email: string;
  organisasi: string; // mis. Marketing
  posisi: string; // mis. CRM
  jabatan: string; // mis. Staff CRM
  pangkat: string; // mis. Staff / Koordinator / SPV
  statusKerja: string; // mis. Kontrak / Tetap
  tglMasuk: string; // "YYYY-MM-DD" atau ''
}

export const emptyKaryawan = (): Karyawan => ({ nip: '', email: '', organisasi: '', posisi: '', jabatan: '', pangkat: '', statusKerja: '', tglMasuk: '' });

/** Kolom data karyawan di tabel akun (ditambahkan belakangan). */
const KARYAWAN_COLUMNS = {
  nip: 'VARCHAR(30) NULL',
  email: 'VARCHAR(150) NULL',
  organisasi: 'VARCHAR(100) NULL',
  posisi: 'VARCHAR(100) NULL',
  jabatan: 'VARCHAR(100) NULL',
  pangkat: 'VARCHAR(50) NULL',
  status_kerja: "VARCHAR(30) NULL COMMENT 'Kontrak / Tetap / ...'",
  tgl_masuk: 'DATE NULL',
};

const tableReady = globalThis as unknown as { loginTable?: Promise<void>; loginKaryawan?: Promise<void> };

/** Tabel akun + kolom data karyawan. */
function ensureTable(): Promise<void> {
  tableReady.loginKaryawan ??= ensureBaseTable()
    .then(() => ensureColumns(USER_TABLE, KARYAWAN_COLUMNS))
    .catch((err) => {
      tableReady.loginKaryawan = undefined;
      throw err;
    });
  return tableReady.loginKaryawan;
}

/** Tabel akun CRM di database dataslu, dibuat otomatis jika belum ada. */
function ensureBaseTable(): Promise<void> {
  tableReady.loginTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${USER_TABLE} (
         id INT AUTO_INCREMENT PRIMARY KEY,
         username VARCHAR(50) NOT NULL,
         nama VARCHAR(100) NOT NULL,
         password_hash VARCHAR(255) NOT NULL,
         role ENUM('superadmin', 'admin', 'cs') NOT NULL DEFAULT 'cs',
         nama_cs VARCHAR(100) NULL COMMENT 'nama CS di data_transaksi.cs, untuk filter per CS',
         aktif TINYINT(1) NOT NULL DEFAULT 1,
         last_login DATETIME NULL,
         created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
         updated_at DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
         UNIQUE KEY uq_${USER_TABLE}_username (username)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(async () => {
      // Tabel lama belum mengenal peran superadmin.
      const [cols] = await pool.query<RowDataPacket[]>(`SHOW COLUMNS FROM ${USER_TABLE} LIKE 'role'`);
      if (cols[0] && !String(cols[0].Type).includes('superadmin')) {
        await pool.query(`ALTER TABLE ${USER_TABLE} MODIFY role ENUM('superadmin', 'admin', 'cs') NOT NULL DEFAULT 'cs'`);
      }
    })
    .catch((err) => {
      tableReady.loginTable = undefined;
      throw err;
    });
  return tableReady.loginTable;
}

function toUser(row: RowDataPacket): UserRecord {
  return {
    id: row.id,
    username: row.username,
    nama: row.nama,
    passwordHash: row.password_hash,
    role: row.role,
    namaCs: row.nama_cs,
    aktif: row.aktif === 1,
    lastLogin: row.last_login,
    createdAt: row.created_at,
    karyawan: {
      nip: row.nip ?? '',
      email: row.email ?? '',
      organisasi: row.organisasi ?? '',
      posisi: row.posisi ?? '',
      jabatan: row.jabatan ?? '',
      pangkat: row.pangkat ?? '',
      statusKerja: row.status_kerja ?? '',
      tglMasuk: row.tgl_masuk ? String(row.tgl_masuk).slice(0, 10) : '',
    },
  };
}

const karyawanArgs = (k: Karyawan) => [k.nip || null, k.email || null, k.organisasi || null, k.posisi || null, k.jabatan || null, k.pangkat || null, k.statusKerja || null, k.tglMasuk || null];
const KARYAWAN_SET = 'nip = ?, email = ?, organisasi = ?, posisi = ?, jabatan = ?, pangkat = ?, status_kerja = ?, tgl_masuk = ?';

/** Simpan data karyawan satu akun. */
export async function updateKaryawan(id: number, k: Karyawan) {
  await ensureTable();
  await pool.query(`UPDATE ${USER_TABLE} SET ${KARYAWAN_SET} WHERE id = ?`, [...karyawanArgs(k), id]);
}

export async function countUsers(): Promise<number> {
  await ensureTable();
  const [[row]] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM ${USER_TABLE}`);
  return row.n;
}

export async function findUserByUsername(username: string): Promise<UserRecord | null> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM ${USER_TABLE} WHERE username = ?`, [username]);
  return rows[0] ? toUser(rows[0]) : null;
}

export async function findUserById(id: number): Promise<UserRecord | null> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM ${USER_TABLE} WHERE id = ?`, [id]);
  return rows[0] ? toUser(rows[0]) : null;
}

export async function listUsers(): Promise<UserRecord[]> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT * FROM ${USER_TABLE} ORDER BY aktif DESC, role, nama`);
  return rows.map(toUser);
}

export async function countActiveAdmins(): Promise<number> {
  await ensureTable();
  const [[row]] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM ${USER_TABLE} WHERE role IN ('superadmin', 'admin') AND aktif = 1`);
  return row.n;
}

export async function insertUser(u: { username: string; nama: string; passwordHash: string; role: Role; namaCs: string | null }): Promise<number> {
  await ensureTable();
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO ${USER_TABLE} (username, nama, password_hash, role, nama_cs) VALUES (?, ?, ?, ?, ?)`,
    [u.username, u.nama, u.passwordHash, u.role, u.namaCs],
  );
  return res.insertId;
}

export async function updateUserProfile(id: number, u: { nama: string; role: Role; namaCs: string | null }) {
  await pool.query(`UPDATE ${USER_TABLE} SET nama = ?, role = ?, nama_cs = ? WHERE id = ?`, [u.nama, u.role, u.namaCs, id]);
}

export async function updateUserPassword(id: number, passwordHash: string) {
  await pool.query(`UPDATE ${USER_TABLE} SET password_hash = ? WHERE id = ?`, [passwordHash, id]);
}

export async function setUserActive(id: number, aktif: boolean) {
  await pool.query(`UPDATE ${USER_TABLE} SET aktif = ? WHERE id = ?`, [aktif ? 1 : 0, id]);
}

export async function touchLastLogin(id: number) {
  await pool.query(`UPDATE ${USER_TABLE} SET last_login = NOW() WHERE id = ?`, [id]);
}
