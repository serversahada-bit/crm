'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { copyMonth, createMatriks, deleteMatriks, nextUrutan, previousMonthWith, replaceDivisi, updateMatriks } from '@/lib/matriks';
import { divisiLabel, isDivisi, parseMatriksSheet, matriksTextFromRows } from '@/lib/matriksForm';
import { readUploadRows } from '@/lib/xlsxRead';
import { field, FormState } from '@/lib/userForm';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);
const BULAN_RE = /^\d{4}-\d{2}$/;

export async function saveMatriks(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const bulan = field(fd, 'bulan');
  if (!BULAN_RE.test(bulan)) return { error: 'Bulan tidak valid.' };
  const divisi = field(fd, 'divisi');
  if (!isDivisi(divisi)) return { error: 'Pilih divisi.' };
  const matriks = clean(field(fd, 'matriks'), 300);
  if (!matriks) return { error: 'Poin matriks wajib diisi.' };
  const urutanRaw = Number(field(fd, 'urutan'));
  const id = Number(field(fd, 'id'));
  const editing = Number.isInteger(id) && id > 0;
  const urutan = Number.isInteger(urutanRaw) && urutanRaw > 0 ? Math.min(urutanRaw, 999) : await nextUrutan(bulan, divisi);
  const input = {
    bulan,
    divisi,
    urutan,
    matriks,
    norm: clean(field(fd, 'norm'), 200),
    result: clean(field(fd, 'result'), 200),
    argument: clean(field(fd, 'argument'), 1000),
    koreksi: clean(field(fd, 'koreksi'), 1000),
  };
  if (editing) {
    if (!(await updateMatriks(id, input, me.username))) return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  } else await createMatriks([input], me.username);
  refresh();
  return { ok: `Matriks "${matriks.slice(0, 40)}" (${divisiLabel(divisi)}) tersimpan.` };
}

export async function deleteMatriksAction(fd: FormData) {
  await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deleteMatriks(id);
  refresh();
}

/** Salin poin matriks & norm dari bulan terakhir yang ada datanya ke bulan ini (hanya bila bulan ini masih kosong). */
export async function copyMatriksAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const bulan = field(fd, 'bulan');
  const divisi = field(fd, 'divisi');
  if (!BULAN_RE.test(bulan) || !isDivisi(divisi)) return { error: 'Bulan / divisi tidak valid.' };
  const from = await previousMonthWith(bulan, divisi);
  if (!from) return { error: `Belum ada matriks ${divisiLabel(divisi)} di bulan sebelumnya untuk disalin.` };
  const count = await copyMonth(from, bulan, divisi, me.username);
  refresh();
  return { ok: `${count} poin matriks disalin dari ${from}. Tinggal isi Result, Argument, dan Koreksi.` };
}

export async function importMatriksSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const bulan = field(fd, 'bulan');
  const divisi = field(fd, 'divisi');
  if (!BULAN_RE.test(bulan) || !isDivisi(divisi)) return { error: 'Pilih bulan dan divisi.' };
  // File dari HC (Excel / CSV) diutamakan; tanpa file, pakai teks yang ditempel.
  const file = fd.get('file');
  let text = field(fd, 'data');
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) return { error: 'File terlalu besar (maks. 5 MB).' };
    try {
      // Sheet bernama sama dengan divisi dipakai bila ada (mis. "CS CRM"), selain itu sheet pertama.
      text = matriksTextFromRows(await readUploadRows(file, divisiLabel(divisi)));
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'File tidak bisa dibaca.' };
    }
  }
  const rows = parseMatriksSheet(text, bulan, divisi);
  if (!rows.length) return { error: 'Tidak ada baris matriks yang terbaca. Upload file HC (harus ada kolom MATRIKS), atau tempel kolom NO sampai KOREKSI.' };
  await replaceDivisi(bulan, divisi, rows, me.username);
  refresh();
  return { ok: `${rows.length} poin matriks ${divisiLabel(divisi)} diimpor untuk ${bulan}.` };
}
