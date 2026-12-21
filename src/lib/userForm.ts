import { PASSWORD_MIN_LENGTH } from './password';
import type { Role } from './roles';
import type { Karyawan } from './users';

/** Hasil server action form: pesan error atau sukses yang ditampilkan di form. */
export type FormState = { error?: string; ok?: string } | undefined;

export function field(fd: FormData, name: string): string {
  return String(fd.get(name) ?? '').trim();
}

export function readUsername(fd: FormData): string {
  return field(fd, 'username').toLowerCase();
}

export function usernameError(username: string): string | null {
  if (!/^[a-z0-9._-]{3,50}$/.test(username)) return 'Username 3-50 karakter: huruf kecil, angka, titik, minus, atau garis bawah.';
  return null;
}

/** Cek password baru + konfirmasinya. */
export function newPasswordError(fd: FormData, name = 'password', confirm = 'konfirmasi'): string | null {
  const password = String(fd.get(name) ?? '');
  if (password.length < PASSWORD_MIN_LENGTH) return `Password minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  if (password !== String(fd.get(confirm) ?? '')) return 'Konfirmasi password tidak sama.';
  return null;
}

/** Peran dari form: hanya admin / cs (Super Admin tidak bisa dipilih lewat form). */
export function readRole(fd: FormData): Role {
  return field(fd, 'role') === 'admin' ? 'admin' : 'cs';
}

/** Hanya izinkan redirect ke path internal. */
export function safeNext(raw: string): string {
  return raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/login') ? raw : '/';
}

export const DB_ERROR = 'Database tidak bisa diakses. Pastikan MySQL menyala dan pengaturan DB_* di .env.local / Environment Variables server benar.';

/** Data karyawan dari form Pengguna. */
export function readKaryawan(fd: FormData): Karyawan {
  const clip = (name: string, max: number) => field(fd, name).replace(/\s+/g, ' ').slice(0, max);
  const tgl = field(fd, 'tgl_masuk');
  return {
    nip: clip('nip', 30),
    email: clip('email', 150).toLowerCase(),
    organisasi: clip('organisasi', 100),
    posisi: clip('posisi', 100),
    jabatan: clip('jabatan', 100),
    pangkat: clip('pangkat', 50),
    statusKerja: clip('status_kerja', 30),
    tglMasuk: /^\d{4}-\d{2}-\d{2}$/.test(tgl) ? tgl : '',
  };
}
