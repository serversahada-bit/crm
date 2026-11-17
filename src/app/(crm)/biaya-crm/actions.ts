'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { BiayaInput, createBiaya, deleteBiaya, parseSheet, replaceDates, updateBiaya } from '@/lib/biayaCrm';
import { BIAYA_FIELDS, emptyBiaya } from '@/lib/biayaCrmForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

function readId(fd: FormData): number {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function readInput(fd: FormData): BiayaInput | string {
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return 'Tanggal wajib diisi.';
  const keterangan = field(fd, 'keterangan').replace(/\s+/g, ' ');
  if (keterangan.length > 200) return 'Keterangan maksimal 200 karakter.';
  const values = emptyBiaya();
  for (const f of BIAYA_FIELDS) values[f.key] = parseMoney(field(fd, f.key));
  if (BIAYA_FIELDS.every((f) => values[f.key] === 0)) return 'Semua angka masih 0. Isi minimal satu angka.';
  return { tanggal, keterangan, values };
}

/** Tambah (tanpa id) atau ubah (dengan id) satu item biaya. */
export async function saveBiaya(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const input = readInput(fd);
  if (typeof input === 'string') return { error: input };
  const id = readId(fd);
  if (id) {
    if (!(await updateBiaya(id, input, me.username))) return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  } else await createBiaya(input, me.username);
  refresh();
  return { ok: `Biaya ${formatDate(input.tanggal)}${input.keterangan ? ` (${input.keterangan})` : ''} tersimpan.` };
}

export async function deleteBiayaAction(fd: FormData) {
  await requireUser();
  const id = readId(fd);
  if (!id) return;
  await deleteBiaya(id);
  refresh();
}

/** Impor data yang di-copy dari Google Sheet lama; biaya pada tanggal yang ada di data impor diganti. */
export async function importBiayaSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const month = field(fd, 'bulan');
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: 'Bulan tidak valid.' };
  const inputs = parseSheet(field(fd, 'data'), month);
  if (inputs.length === 0) {
    return { error: 'Tidak ada baris yang terbaca. Copy baris data dari sheet, mulai dari kolom Tanggal sampai kolom Ongkir.' };
  }
  await replaceDates(inputs, me.username);
  refresh();
  const dates = [...new Set(inputs.map((i) => i.tanggal))].sort();
  return { ok: `${inputs.length} biaya diimpor untuk ${dates.length} tanggal (${formatDate(dates[0])} - ${formatDate(dates[dates.length - 1])}).` };
}
