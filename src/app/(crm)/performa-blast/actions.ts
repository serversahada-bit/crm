'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireUser } from '@/lib/auth';
import { isJpProduct, jpProductLabel } from '@/lib/jadwalPromoForm';
import { deletePerforma, insertPerforma, updatePerforma, upsertPerforma } from '@/lib/performaBlast';
import { toFormData } from '@/lib/sheetCells';
import { emptyBlastValues, parsePerformaSheet, RESULT_FIELDS, SPEND_FIELDS } from '@/lib/performaBlastForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

/** Simpan satu baris tabel performa blast: tambah (id null) atau ubah. Isian memakai nama field form lama. */
export async function savePerformaRow(id: number | null, row: Record<string, string>): Promise<{ id?: number; error?: string }> {
  const me = await requireUser();
  const fd = toFormData(row);
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return { error: 'Tanggal wajib diisi.' };
  const produk = field(fd, 'produk');
  if (!isJpProduct(produk)) return { error: 'Pilih produk.' };
  const values = emptyBlastValues();
  for (const f of [...SPEND_FIELDS, ...RESULT_FIELDS]) values[f.key] = Math.min(parseMoney(field(fd, f.key)), 100_000_000_000);
  if (Object.values(values).every((v) => v === 0)) return { error: 'Semua angka masih 0. Isi minimal satu angka.' };
  const input = { tanggal, produk, values, catatan: field(fd, 'catatan').replace(/\s+/g, ' ').slice(0, 300) };
  const what = `${jpProductLabel(produk)} ${formatDate(tanggal)}`;
  if (id) {
    const result = await updatePerforma(id, input, me.username);
    if (result === 'duplikat') return { error: `Data ${what} sudah ada di baris lain. Ubah baris tersebut.` };
    if (result === 'hilang') return { error: 'Data ini sudah dihapus orang lain. Muat ulang halaman.' };
    refresh();
    return { id };
  }
  // __token = tiket baris baru dari browser: kiriman ulang (koneksi putus) tidak membuat baris dobel.
  const newId = await saveOnce(row.__token, () => insertPerforma(input, me.username), (rid) => updatePerforma(rid, input, me.username));
  if (newId === 'duplikat') return { error: `Data ${what} sudah ada di baris lain. Ubah baris tersebut.` };
  refresh();
  return { id: newId };
}

export async function deletePerformaRow(id: number): Promise<void> {
  await requireUser();
  if (Number.isInteger(id) && id > 0) await deletePerforma(id);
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
