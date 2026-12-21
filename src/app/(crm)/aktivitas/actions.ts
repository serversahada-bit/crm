'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireAdmin, requireUser } from '@/lib/auth';
import { isAdminRole } from '@/lib/roles';
import { addTask, findTask, isPeriode, removeTask, setCheck, updateTask } from '@/lib/checklist';
import { AKTIVITAS_TABLE, createAktivitas, deleteAktivitas, replaceImported, updateAktivitas } from '@/lib/aktivitas';
import { csValue, getScope, NOT_OWN, ownsRow } from '@/lib/scope';
import { AktivitasInput, isAktivitasStatus, parseAktivitasSheet } from '@/lib/aktivitasForm';
import { TIME_RE } from '@/lib/blastingForm';
import { DATE_RE } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Admin / SPV / Koordinator boleh mengubah semua baris; CS hanya aktivitasnya sendiri dan nama selalu namanya.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);

function validDate(tanggal: string): boolean {
  return DATE_RE.test(tanggal) && tanggal >= '2020-01-01' && tanggal <= '2100-12-31';
}

function readFields(get: (name: string) => string): AktivitasInput | string {
  const tanggal = get('tanggal');
  if (!validDate(tanggal)) return 'Tanggal wajib diisi.';
  const nama = clean(get('nama'), 100).toUpperCase();
  if (!nama) return 'Nama wajib diisi.';
  const aktivitas = clean(get('aktivitas'), 500);
  if (!aktivitas) return 'Aktivitas wajib diisi.';
  const status = get('status');
  if (!isAktivitasStatus(status)) return 'Pilih status.';
  const mulai = get('mulai');
  const selesai = get('selesai');
  if ((mulai && !TIME_RE.test(mulai)) || (selesai && !TIME_RE.test(selesai))) return 'Format jam tidak valid.';
  if (mulai && selesai && selesai < mulai) return 'Jam selesai tidak boleh sebelum jam mulai.';
  return {
    tanggal,
    nama,
    posisi: clean(get('posisi'), 50).toUpperCase(),
    aktivitas,
    status,
    mulai,
    selesai,
    remarks: clean(get('remarks'), 1000),
    feedback: clean(get('feedback'), 500),
  };
}

export type GridRowInput = Partial<Record<'tanggal' | 'nama' | 'posisi' | 'aktivitas' | 'status' | 'mulai' | 'selesai' | 'remarks' | 'feedback', string>> & {
  id?: number | null;
  token?: string; // tiket baris baru (anti dobel saat dikirim ulang)
};

/** Simpan satu baris dari tabel isian (seperti spreadsheet): tanpa id = baris baru, dengan id = ubah. */
export async function saveAktivitasRow(row: GridRowInput): Promise<{ id?: number; error?: string }> {
  const me = await requireUser();
  const scope = await getScope();
  const id = Number(row.id);
  if (Number.isInteger(id) && id > 0 && !(await ownsRow(scope, AKTIVITAS_TABLE, 'nama', id))) return { error: NOT_OWN };
  const input = readFields((name) => (name === 'nama' ? csValue(scope, String(row.nama ?? '')) : String(row[name as keyof GridRowInput] ?? '')).trim());
  if (typeof input === 'string') return { error: input };
  if (Number.isInteger(id) && id > 0) {
    if (!(await updateAktivitas(id, input, me.username))) return { error: 'Baris ini sudah dihapus orang lain.' };
    refresh();
    return { id };
  }
  const newId = await saveOnce(row.token, () => createAktivitas([input], me.username), (rid) => updateAktivitas(rid, input, me.username));
  refresh();
  return { id: newId };
}

export async function deleteAktivitasRow(id: number): Promise<void> {
  await requireUser();
  if (!Number.isInteger(id) || id <= 0) return;
  if (!(await ownsRow(await getScope(), AKTIVITAS_TABLE, 'nama', id))) return;
  await deleteAktivitas(id);
  refresh();
}

export async function importAktivitasSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  // Import mengganti data impor semua orang di tanggal itu, jadi khusus Admin / SPV / Koordinator.
  const me = await requireAdmin();
  const tanggal = field(fd, 'tanggal');
  if (!validDate(tanggal)) return { error: 'Pilih tanggal untuk data yang ditempel.' };
  const { rows, skipped } = parseAktivitasSheet(field(fd, 'data'), tanggal);
  if (!rows.length) return { error: 'Tidak ada aktivitas yang terbaca. Copy kolom NAME sampai FEEDBACK dari sheet, lalu tempel di sini.' };
  await replaceImported(tanggal, rows, me.username);
  refresh();
  const people = new Set(rows.map((r) => r.nama)).size;
  return {
    ok: `${rows.length} aktivitas dari ${people} orang diimpor untuk ${formatDate(tanggal)}${skipped ? `, ${skipped} baris dilewati karena nama/status tidak terbaca` : ''}.`,
  };
}

/** Centang / batal centang satu tugas rutin (pada periode tugasnya). CS hanya boleh mencentang lembar kerjanya sendiri. */
export async function toggleTaskAction(fd: FormData) {
  const me = await requireUser();
  const tanggal = field(fd, 'tanggal');
  const taskId = Number(field(fd, 'tugas'));
  const nama = field(fd, 'nama').toUpperCase();
  if (!validDate(tanggal) || !Number.isInteger(taskId) || taskId <= 0 || !nama) return;
  if (!isAdminRole(me.role) && (me.namaCs ?? '').toUpperCase() !== nama) return;
  const task = await findTask(taskId);
  if (!task) return;
  await setCheck(tanggal, task, nama, field(fd, 'done') === '1', me.username);
  refresh();
}

/**
 * Admin menambah (id null) atau mengubah satu tugas rutin dari tabel lembar kerja.
 * `untuk` kosong = semua orang, selain itu nama orang (huruf besar).
 */
export async function saveTaskRow(row: { id: number | null; tugas: string; periode: string; untuk: string[]; token?: string }): Promise<{ id?: number; error?: string }> {
  const me = await requireAdmin();
  const tugas = clean(row.tugas, 300);
  if (!tugas) return { error: 'Tugas wajib diisi.' };
  if (!isPeriode(row.periode)) return { error: 'Pilih periode tugas.' };
  const untuk = [...new Set(row.untuk.map((n) => clean(n.replace(/\|/g, ' '), 100).toUpperCase()).filter(Boolean))].sort();
  if (untuk.join('|').length > 1000) return { error: 'Terlalu banyak orang untuk satu tugas.' };
  if (row.id) {
    if (!(await updateTask(row.id, untuk, tugas, row.periode))) return { error: 'Tugas ini sudah dihapus. Muat ulang halaman.' };
    refresh();
    return { id: row.id };
  }
  const periode = row.periode;
  const id = await saveOnce(row.token, () => addTask(untuk, tugas, periode, me.username), (rid) => updateTask(rid, untuk, tugas, periode));
  refresh();
  return { id };
}

/** Tugas dinonaktifkan; centang di hari-hari sebelumnya tetap tersimpan. */
export async function deleteTaskRow(id: number): Promise<void> {
  await requireAdmin();
  if (Number.isInteger(id) && id > 0) await removeTask(id);
  refresh();
}
