'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireAdmin } from '@/lib/auth';
import { copyMonth, createOneMatriks, deleteMatriks, nextUrutan, previousMonthWith, replaceDivisi, updateMatriks } from '@/lib/matriks';
import { divisiLabel, isDivisi, parseMatriksSheet, matriksTextFromRows } from '@/lib/matriksForm';
import { readUploadRows } from '@/lib/xlsxRead';
import { field, FormState } from '@/lib/userForm';

// Matriks KPI tim hanya diisi Admin / SPV / Koordinator.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);
const BULAN_RE = /^\d{4}-\d{2}$/;

/** Simpan satu baris tabel matriks: tambah (id null) atau ubah. No urut kosong = paling bawah. */
export async function saveMatriksRow(id: number | null, v: Record<string, string>): Promise<{ id?: number; error?: string; urutan?: number }> {
  const me = await requireAdmin();
  const bulan = v.bulan ?? '';
  if (!BULAN_RE.test(bulan)) return { error: 'Bulan tidak valid.' };
  const divisi = v.divisi ?? '';
  if (!isDivisi(divisi)) return { error: 'Pilih divisi.' };
  const matriks = clean(v.matriks ?? '', 300);
  if (!matriks) return { error: 'Poin matriks wajib diisi.' };
  const urutanRaw = Number(v.urutan);
  const urutan = Number.isInteger(urutanRaw) && urutanRaw > 0 ? Math.min(urutanRaw, 999) : await nextUrutan(bulan, divisi);
  const input = {
    bulan,
    divisi,
    urutan,
    matriks,
    norm: clean(v.norm ?? '', 200),
    result: clean(v.result ?? '', 200),
    argument: clean(v.argument ?? '', 1000),
    koreksi: clean(v.koreksi ?? '', 1000),
  };
  if (id) {
    if (!(await updateMatriks(id, input, me.username))) return { error: 'Data ini sudah dihapus orang lain. Muat ulang halaman.' };
    refresh();
    return { id, urutan };
  }
  // __token = tiket baris baru dari browser: kiriman ulang (koneksi putus) tidak membuat baris dobel.
  const newId = await saveOnce(v.__token, () => createOneMatriks(input, me.username), (rid) => updateMatriks(rid, input, me.username));
  refresh();
  return { id: newId, urutan };
}

export async function deleteMatriksRow(id: number): Promise<void> {
  await requireAdmin();
  if (Number.isInteger(id) && id > 0) await deleteMatriks(id);
  refresh();
}

/** Salin poin matriks & norm dari bulan terakhir yang ada datanya ke bulan ini (hanya bila bulan ini masih kosong). */
export async function copyMatriksAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireAdmin();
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
  const me = await requireAdmin();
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
