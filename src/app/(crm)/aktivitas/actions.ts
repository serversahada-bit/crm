'use server';

import { refresh } from 'next/cache';
import { requireAdmin, requireUser } from '@/lib/auth';
import { addTask, findTask, isPeriode, PERIODES, removeTask, setCheck, updateTask } from '@/lib/checklist';
import { createAktivitas, deleteAktivitas, replaceImported, updateAktivitas } from '@/lib/aktivitas';
import { AktivitasInput, isAktivitasStatus, parseAktivitasSheet } from '@/lib/aktivitasForm';
import { TIME_RE } from '@/lib/blastingForm';
import { DATE_RE } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);

function validDate(tanggal: string): boolean {
  return DATE_RE.test(tanggal) && tanggal >= '2020-01-01' && tanggal <= '2100-12-31';
}

function readInput(fd: FormData): AktivitasInput | string {
  const tanggal = field(fd, 'tanggal');
  if (!validDate(tanggal)) return 'Tanggal wajib diisi.';
  const nama = clean(field(fd, 'nama'), 100).toUpperCase();
  if (!nama) return 'Nama wajib diisi.';
  const aktivitas = clean(field(fd, 'aktivitas'), 500);
  if (!aktivitas) return 'Aktivitas wajib diisi.';
  const status = field(fd, 'status');
  if (!isAktivitasStatus(status)) return 'Pilih status.';
  const mulai = field(fd, 'mulai');
  const selesai = field(fd, 'selesai');
  if ((mulai && !TIME_RE.test(mulai)) || (selesai && !TIME_RE.test(selesai))) return 'Format jam tidak valid.';
  if (mulai && selesai && selesai < mulai) return 'Jam selesai tidak boleh sebelum jam mulai.';
  return {
    tanggal,
    nama,
    posisi: clean(field(fd, 'posisi'), 50).toUpperCase(),
    aktivitas,
    status,
    mulai,
    selesai,
    remarks: clean(field(fd, 'remarks'), 1000),
    feedback: clean(field(fd, 'feedback'), 500),
  };
}

/** Tambah (tanpa id) atau ubah (dengan id) satu aktivitas. */
export async function saveAktivitas(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const input = readInput(fd);
  if (typeof input === 'string') return { error: input };
  const id = Number(field(fd, 'id'));
  if (Number.isInteger(id) && id > 0) {
    if (!(await updateAktivitas(id, input, me.username))) return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  } else await createAktivitas([input], me.username);
  refresh();
  return { ok: `Aktivitas ${input.nama} (${formatDate(input.tanggal)}) tersimpan.` };
}

export async function deleteAktivitasAction(fd: FormData) {
  await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deleteAktivitas(id);
  refresh();
}

export async function importAktivitasSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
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
  if (me.role !== 'admin' && (me.namaCs ?? '').toUpperCase() !== nama) return;
  const task = await findTask(taskId);
  if (!task) return;
  await setCheck(tanggal, task, nama, field(fd, 'done') === '1', me.username);
  refresh();
}

/** Nama orang dari checkbox `untuk` + isian bebas `untuk_lain` (dipisah koma), huruf besar, tanpa duplikat. */
function readUntuk(fd: FormData): string[] {
  const picked = fd.getAll('untuk').map(String);
  const typed = field(fd, 'untuk_lain').split(/[,;\n]+/);
  return [...new Set([...picked, ...typed].map((n) => clean(n.replace(/\|/g, ' '), 100).toUpperCase()).filter(Boolean))].sort();
}

/**
 * Admin menambah (tanpa id) atau mengubah (dengan id) tugas rutin: untuk semua orang atau beberapa orang tertentu,
 * periode harian / pekanan / bulanan.
 */
export async function saveTaskAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const tugas = clean(field(fd, 'tugas'), 300);
  if (!tugas) return { error: 'Tugas wajib diisi.' };
  const periode = field(fd, 'periode');
  if (!isPeriode(periode)) return { error: 'Pilih periode tugas.' };
  const untuk = field(fd, 'mode') === 'pilih' ? readUntuk(fd) : [];
  if (field(fd, 'mode') === 'pilih' && !untuk.length) return { error: 'Centang minimal satu orang, atau pilih "Semua orang".' };
  if (untuk.join('|').length > 1000) return { error: 'Terlalu banyak orang untuk satu tugas.' };

  const id = Number(field(fd, 'id'));
  const editing = Number.isInteger(id) && id > 0;
  if (editing) {
    if (!(await updateTask(id, untuk, tugas, periode))) return { error: 'Tugas ini sudah dihapus. Tutup lalu tambah ulang.' };
  } else await addTask(untuk, tugas, periode, me.username);
  refresh();
  const label = PERIODES.find((p) => p.value === periode)!.label.toLowerCase();
  const who = untuk.length ? untuk.join(', ') : 'semua orang';
  return { ok: `Tugas ${label} "${tugas}" ${editing ? 'diubah' : 'ditambahkan'} untuk ${who}.` };
}

export async function removeTaskAction(fd: FormData) {
  await requireAdmin();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await removeTask(id);
  refresh();
}
