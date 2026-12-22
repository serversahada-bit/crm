'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { addNote, deleteNote, findNote, NOTE_MAX_LENGTH } from '@/lib/customerNotes';
import { isAdminRole } from '@/lib/roles';
import { getScope, ownPhones } from '@/lib/scope';
import { field } from '@/lib/userForm';

/** CS hanya boleh menulis catatan untuk customer miliknya (pegangan / yang dia layani), sama seperti membuka detailnya. */
async function canAccess(phone: string): Promise<boolean> {
  const own = await ownPhones(await getScope());
  return !own || own.has(phone);
}

/** Tambah catatan customer. Semua user yang login boleh menulis untuk customer yang bisa dia buka. */
export async function addNoteAction(fd: FormData) {
  const me = await requireUser();
  const phone = field(fd, 'phone').replace(/\D/g, '');
  // Baris baru dipertahankan, spasi berlebih di tiap baris dirapikan.
  const isi = field(fd, 'isi')
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, NOTE_MAX_LENGTH);
  if (!/^\d{8,15}$/.test(phone) || !isi || !(await canAccess(phone))) return;
  await addNote(phone, isi, me.username, me.namaCs || me.nama || me.username);
  refresh();
}

/** Hapus catatan: hanya pembuatnya atau admin / SPV / koordinator. */
export async function deleteNoteAction(fd: FormData) {
  const me = await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  const note = await findNote(id);
  if (!note || !(note.by === me.username || isAdminRole(me.role)) || !(await canAccess(note.phone))) return;
  await deleteNote(id);
  refresh();
}
