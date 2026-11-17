'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { createProgres, deleteProgres, ProgresInput, updateProgres } from '@/lib/progres';
import { emptyProgres, isProgresProduct, isProgresTeam, progresProductLabel, PROGRES_FIELDS } from '@/lib/progresForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

function readId(fd: FormData): number {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

function readInput(fd: FormData): ProgresInput | string {
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return 'Tanggal wajib diisi.';
  const tim = field(fd, 'tim');
  if (!isProgresTeam(tim)) return 'Pilih tim.';
  const nama = field(fd, 'nama').replace(/\s+/g, ' ').toUpperCase();
  if (!nama || nama.length > 100) return 'Nama CS wajib diisi (maks. 100 karakter).';
  const produk = field(fd, 'produk');
  if (!isProgresProduct(produk)) return 'Pilih produk.';
  const values = emptyProgres();
  for (const f of PROGRES_FIELDS) values[f.key] = Math.min(parseMoney(field(fd, f.key)), 1_000_000);
  if (PROGRES_FIELDS.every((f) => values[f.key] === 0)) return 'Semua angka masih 0. Isi minimal satu angka.';
  return { tanggal, tim, nama, produk, values };
}

/** Tambah (tanpa id) atau ubah (dengan id) progres satu CS untuk satu produk pada satu tanggal. */
export async function saveProgres(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const input = readInput(fd);
  if (typeof input === 'string') return { error: input };
  const id = readId(fd);
  const result = id ? await updateProgres(id, input, me.username) : await createProgres(input, me.username);
  const what = `${input.nama} - ${progresProductLabel(input.produk)} ${formatDate(input.tanggal)}`;
  if (result === 'duplikat') return { error: `Data ${what} sudah ada. Edit baris tersebut di tabel.` };
  if (result === 'hilang') return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  refresh();
  return { ok: `${what} tersimpan.` };
}

export async function deleteProgresAction(fd: FormData) {
  await requireUser();
  const id = readId(fd);
  if (!id) return;
  await deleteProgres(id);
  refresh();
}
