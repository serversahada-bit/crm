'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { isJpProduct, jpProductLabel } from '@/lib/jadwalPromoForm';
import { deletePerforma, updatePerforma, upsertPerforma } from '@/lib/performaBlast';
import { emptyBlastValues, parsePerformaSheet, RESULT_FIELDS, SPEND_FIELDS } from '@/lib/performaBlastForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

/** Tambah (tanpa id; tanggal + produk yang sudah ada ditimpa) atau ubah (dengan id). */
export async function savePerforma(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return { error: 'Tanggal wajib diisi.' };
  const produk = field(fd, 'produk');
  if (!isJpProduct(produk)) return { error: 'Pilih produk.' };
  const values = emptyBlastValues();
  for (const f of [...SPEND_FIELDS, ...RESULT_FIELDS]) values[f.key] = Math.min(parseMoney(field(fd, f.key)), 100_000_000_000);
  if (Object.values(values).every((v) => v === 0)) return { error: 'Semua angka masih 0. Isi minimal satu angka.' };
  const input = { tanggal, produk, values, catatan: field(fd, 'catatan').replace(/\s+/g, ' ').slice(0, 300) };
  const what = `${jpProductLabel(produk)} ${formatDate(tanggal)}`;
  const id = Number(field(fd, 'id'));
  if (Number.isInteger(id) && id > 0) {
    const result = await updatePerforma(id, input, me.username);
    if (result === 'duplikat') return { error: `Data ${what} sudah ada. Edit baris tersebut di tabel.` };
    if (result === 'hilang') return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  } else await upsertPerforma([input], me.username);
  refresh();
  return { ok: `Performa blast ${what} tersimpan.` };
}

export async function deletePerformaAction(fd: FormData) {
  await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deletePerforma(id);
  refresh();
}

export async function importPerformaSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const produk = field(fd, 'produk');
  if (!isJpProduct(produk)) return { error: 'Pilih produk untuk data yang ditempel.' };
  const { rows, skipped } = parsePerformaSheet(field(fd, 'data'));
  if (!rows.length) return { error: 'Tidak ada baris yang terbaca. Copy kolom TANGGAL sampai CPA dari sheet, lalu tempel di sini.' };
  await upsertPerforma(rows.map((r) => ({ ...r, produk, catatan: '' })), me.username);
  refresh();
  const dates = rows.map((r) => r.tanggal).sort();
  return {
    ok: `${rows.length} hari diimpor untuk ${jpProductLabel(produk)} (${formatDate(dates[0])} - ${formatDate(dates[dates.length - 1])})${skipped ? `, ${skipped} baris dilewati` : ''}.`,
  };
}
