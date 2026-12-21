'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireUser } from '@/lib/auth';
import { createRespon, deleteRespon, getAksi, RESPON_TABLE, ResponInput, updateRespon } from '@/lib/respon';
import { isChatCategory, isResponProduct, normalizePhone } from '@/lib/responForm';
import { DATE_RE } from '@/lib/promoForm';
import { field } from '@/lib/userForm';
import { toFormData } from '@/lib/sheetCells';
import { isAdminRole } from '@/lib/roles';
import { csValue, getScope, NOT_OWN, ownsRow } from '@/lib/scope';

// Admin / SPV / Koordinator boleh mengubah semua baris; CS hanya barisnya sendiri dan nama CS selalu namanya.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);

function readInput(fd: FormData): ResponInput | string {
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return 'Tanggal wajib diisi.';
  const cs = clean(field(fd, 'cs'), 100).toUpperCase();
  if (!cs) return 'Nama CS wajib diisi.';
  const nama = clean(field(fd, 'nama'), 150);
  if (!nama) return 'Nama customer wajib diisi.';
  const nomor = normalizePhone(field(fd, 'nomor'));
  if (nomor && (nomor.length < 9 || nomor.length > 15)) return 'Nomor customer tidak valid (9-15 angka).';
  const produk = field(fd, 'produk');
  if (!isResponProduct(produk)) return 'Pilih produk.';
  const kategori = field(fd, 'kategori');
  if (!isChatCategory(kategori)) return 'Pilih kategori chat.';
  const kendala = clean(field(fd, 'kendala'), 1000);
  if (!kendala) return 'Kendala / respon customer wajib diisi.';
  return {
    tanggal,
    cs,
    nama,
    nomor,
    produk,
    kategori,
    kendala,
    aksi: clean(field(fd, 'aksi'), 200).toUpperCase(),
    autotext: clean(field(fd, 'autotext'), 500),
    ditagih: fd.get('ditagih') === '1',
    hasil: clean(field(fd, 'hasil'), 500),
  };
}

/** Simpan satu baris tabel monitoring respon: tambah (id null) atau ubah. Isian memakai nama field form lama. */
export async function saveResponRow(id: number | null, values: Record<string, string>): Promise<{ id?: number; error?: string; nomor?: string }> {
  const me = await requireUser();
  const scope = await getScope();
  if (id && !(await ownsRow(scope, RESPON_TABLE, 'cs', id))) return { error: NOT_OWN };
  const input = readInput(toFormData({ ...values, cs: csValue(scope, values.cs ?? '') }));
  if (typeof input === 'string') return { error: input };
  // Rekomendasi aksi diisi koor / SPV (admin); isian CS untuk kolom ini diabaikan dan nilai lama dipertahankan.
  if (!isAdminRole(me.role)) input.aksi = id ? await getAksi(id) : '';
  if (id) {
    if (!(await updateRespon(id, input, me.username))) return { error: 'Data ini sudah dihapus orang lain. Muat ulang halaman.' };
    refresh();
    return { id, nomor: input.nomor };
  }
  // __token = tiket baris baru dari browser: kiriman ulang (koneksi putus) tidak membuat baris dobel.
  const newId = await saveOnce(values.__token, () => createRespon(input, me.username), (rid) => updateRespon(rid, input, me.username));
  refresh();
  return { id: newId, nomor: input.nomor };
}

export async function deleteResponRow(id: number): Promise<void> {
  await requireUser();
  if (Number.isInteger(id) && id > 0 && (await ownsRow(await getScope(), RESPON_TABLE, 'cs', id))) await deleteRespon(id);
  refresh();
}
