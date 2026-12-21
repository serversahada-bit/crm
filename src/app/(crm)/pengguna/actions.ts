'use server';

import { refresh } from 'next/cache';
import { createSession, requireAdmin } from '@/lib/auth';
import { hashPassword } from '@/lib/password';
import { canManageUser, isAdminRole } from '@/lib/roles';
import { field, FormState, newPasswordError, readKaryawan, readRole, readUsername, usernameError } from '@/lib/userForm';
import {
  countActiveAdmins,
  findUserById,
  findUserByUsername,
  insertUser,
  setUserActive,
  updateUserPassword,
  updateKaryawan,
  updateUserProfile,
} from '@/lib/users';

const SUPER_ONLY = 'Akun Super Admin hanya bisa diubah oleh Super Admin.';

function readId(fd: FormData): number {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

export async function createUser(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const username = readUsername(fd);
  const nama = field(fd, 'nama');
  const error = usernameError(username) ?? (nama ? null : 'Nama wajib diisi.') ?? newPasswordError(fd);
  if (error) return { error };
  if (await findUserByUsername(username)) return { error: `Username "${username}" sudah dipakai.` };

  const id = await insertUser({
    username,
    nama,
    passwordHash: await hashPassword(String(fd.get('password'))),
    role: readRole(fd),
    namaCs: field(fd, 'nama_cs') || null,
  });
  await updateKaryawan(id, readKaryawan(fd));
  refresh();
  return { ok: `Akun "${username}" berhasil dibuat.` };
}

export async function updateUser(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const target = await findUserById(readId(fd));
  if (!target) return { error: 'Akun tidak ditemukan.' };
  if (!canManageUser(me.role, target.role)) return { error: SUPER_ONLY };
  const nama = field(fd, 'nama');
  if (!nama) return { error: 'Nama wajib diisi.' };
  // Peran Super Admin tetap (tidak bisa diturunkan lewat form).
  const role = target.role === 'superadmin' ? 'superadmin' : readRole(fd);
  if (isAdminRole(target.role) && !isAdminRole(role) && target.aktif && (await countActiveAdmins()) <= 1) {
    return { error: 'Minimal harus ada 1 admin aktif.' };
  }
  await updateUserProfile(target.id, { nama, role, namaCs: field(fd, 'nama_cs') || null });
  await updateKaryawan(target.id, readKaryawan(fd));
  refresh();
  return { ok: target.id === me.id && !isAdminRole(role) ? 'Tersimpan. Anda bukan admin lagi.' : 'Perubahan tersimpan.' };
}

export async function resetPassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const target = await findUserById(readId(fd));
  if (!target) return { error: 'Akun tidak ditemukan.' };
  if (!canManageUser(me.role, target.role)) return { error: SUPER_ONLY };
  const error = newPasswordError(fd);
  if (error) return { error };
  await updateUserPassword(target.id, await hashPassword(String(fd.get('password'))));
  // Sesi lama milik akun ini otomatis tidak berlaku; jika mengganti password sendiri, buat sesi baru.
  if (target.id === me.id) {
    const updated = await findUserById(me.id);
    if (updated) await createSession(updated);
  }
  return { ok: 'Password berhasil diganti. Akun tsb harus login ulang dengan password baru.' };
}

export async function toggleActive(fd: FormData) {
  const me = await requireAdmin();
  const target = await findUserById(readId(fd));
  if (!target || target.id === me.id || !canManageUser(me.role, target.role)) return; // tidak bisa menonaktifkan diri sendiri / Super Admin
  await setUserActive(target.id, !target.aktif);
  refresh();
}
