'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { deleteDay, findDay, parseSheet, saveRows } from '@/lib/promo';
import { DATE_RE, emptyValues, isEmptyValues, isPromoProduct, parseMoney, PROMO_FIELDS, PROMO_PRODUCTS, PromoEntry } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

function readTanggal(fd: FormData): string | null {
  const tanggal = field(fd, 'tanggal');
  return DATE_RE.test(tanggal) && tanggal >= '2020-01-01' && tanggal <= '2100-12-31' ? tanggal : null;
}

/** Isian tanggal yang dipilih di popup, agar data yang sudah ada langsung terisi. */
export async function loadPromoDay(tanggal: string): Promise<PromoEntry | null> {
  await requireUser();
  return DATE_RE.test(tanggal) ? findDay(tanggal) : null;
}

/** Simpan satu produk pada satu tanggal (tambah baru atau timpa). */
export async function savePromo(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const tanggal = readTanggal(fd);
  const produk = field(fd, 'produk');
  if (!tanggal) return { error: 'Tanggal wajib diisi.' };
  if (!isPromoProduct(produk)) return { error: 'Pilih produk.' };
  const values = emptyValues();
  for (const f of PROMO_FIELDS) values[f.key] = parseMoney(field(fd, f.key));
  if (isEmptyValues(values)) return { error: 'Semua angka masih 0. Isi minimal satu angka.' };
  await saveRows([{ tanggal, produk, values }], me.username);
  refresh();
  return { ok: `${PROMO_PRODUCTS.find((p) => p.code === produk)?.label} ${formatDate(tanggal)} tersimpan.` };
}

/** Hapus satu produk, atau semua produk tanggal tsb bila `produk` tidak dikirim. */
export async function deletePromo(fd: FormData) {
  await requireUser();
  const tanggal = readTanggal(fd);
  if (!tanggal) return;
  const produk = field(fd, 'produk');
  await deleteDay(tanggal, isPromoProduct(produk) ? produk : undefined);
  refresh();
}

/** Impor data yang di-copy dari Google Sheet lama (tanggal & produk yang sudah ada ditimpa). */
export async function importPromoSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const days = parseSheet(field(fd, 'data'));
  if (days.length === 0) {
    return { error: 'Tidak ada baris yang terbaca. Copy baris data dari sheet, mulai dari kolom Tanggal sampai kolom Cashback Gamamilk Sereal.' };
  }
  const rows = days.flatMap(({ tanggal, day }) =>
    PROMO_PRODUCTS.filter((p) => !isEmptyValues(day[p.code])).map((p) => ({ tanggal, produk: p.code, values: day[p.code] })),
  );
  await saveRows(rows, me.username);
  refresh();
  const dates = days.map((d) => d.tanggal).sort();
  return { ok: `${days.length} hari diimpor (${formatDate(dates[0])} - ${formatDate(dates[dates.length - 1])}).` };
}
