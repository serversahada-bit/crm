'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { createRespon, deleteRespon, ResponInput, setDitagih, updateRespon, getAksi } from '@/lib/respon';
import { isChatCategory, isResponProduct, normalizePhone } from '@/lib/responForm';
import { DATE_RE } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);

function readId(fd: FormData): number {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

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

/** Tambah (tanpa id) atau ubah (dengan id) satu respon customer. */
export async function saveRespon(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const input = readInput(fd);
  if (typeof input === 'string') return { error: input };
  const id = readId(fd);
  // Rekomendasi aksi diisi koor / SPV (admin); isian CS untuk kolom ini diabaikan dan nilai lama dipertahankan.
  if (me.role !== 'admin') input.aksi = id ? await getAksi(id) : '';
  if (id && !(await updateRespon(id, input, me.username))) return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  if (!id) await createRespon(input, me.username);
  refresh();
  return { ok: `Respon ${input.nama} (${input.cs}, ${formatDate(input.tanggal)}) tersimpan.` };
}

export async function toggleDitagihAction(fd: FormData) {
  const me = await requireUser();
  const id = readId(fd);
  if (!id) return;
  await setDitagih(id, fd.get('ditagih') === '1', me.username);
  refresh();
}

export async function deleteResponAction(fd: FormData) {
  await requireUser();
  const id = readId(fd);
  if (!id) return;
  await deleteRespon(id);
  refresh();
}
