'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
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
