'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireUser } from '@/lib/auth';
import { csValue, getScope, NOT_OWN, ownRows, ownsRow } from '@/lib/scope';
import { deleteNomorRow, findDay, insertNomor, listLatest, NOMOR_TABLE, updateNomor, upsertRows } from '@/lib/nomorWa';
import { isNomorProduct, isNomorStatus, NomorInput, parseNomorSheet } from '@/lib/nomorWaForm';
import { DATE_RE } from '@/lib/promoForm';
import { normalizePhone } from '@/lib/responForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Simpan satu baris tabel status nomor: tambah (id null) atau ubah. */
export async function saveNomorRow(id: number | null, v: Record<string, string>): Promise<{ id?: number; error?: string; nomor?: string }> {
  const me = await requireUser();
  const scope = await getScope(); // CS: hanya barisnya sendiri, nama CS selalu namanya
  if (id && !(await ownsRow(scope, NOMOR_TABLE, 'cs', id))) return { error: NOT_OWN };
  const tanggal = v.tanggal ?? '';
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return { error: 'Tanggal wajib diisi.' };
  const nomor = normalizePhone(v.nomor ?? '');
  if (nomor.length < 9 || nomor.length > 15) return { error: 'Nomor WA tidak valid (9-15 angka).' };
  if (!isNomorStatus(v.status ?? '')) return { error: 'Pilih status.' };
  if (!isNomorProduct(v.produk ?? '')) return { error: 'Pilih produk.' };
  const input: NomorInput = {
    tanggal,
    nomor,
    cs: clean(csValue(scope, v.cs ?? ''), 100).toUpperCase(),
    status: v.status as NomorInput['status'],
    metode: clean(v.metode ?? '', 50),
    jenisData: clean(v.jenis ?? '', 100),
    produk: v.produk as NomorInput['produk'],
    jumlah: clean(v.jumlah ?? '', 100),
    catatan: clean(v.catatan ?? '', 300),
  };
  const dup = { error: `Nomor ${nomor} sudah tercatat di tanggal ${formatDate(tanggal)}. Ubah baris tersebut.` };
  if (id) {
    const result = await updateNomor(id, input, me.username);
    if (result === 'duplikat') return dup;
    if (result === 'hilang') return { error: 'Data ini sudah dihapus orang lain. Muat ulang halaman.' };
    refresh();
    return { id, nomor };
  }
  // __token = tiket baris baru dari browser: kiriman ulang (koneksi putus) tidak membuat baris dobel.
  const newId = await saveOnce(v.__token, () => insertNomor(input, me.username), (rid) => updateNomor(rid, input, me.username));
  if (newId === 'duplikat') return dup;
  refresh();
  return { id: newId, nomor };
}

export async function deleteNomorSheetRow(id: number): Promise<void> {
  await requireUser();
  if (Number.isInteger(id) && id > 0 && (await ownsRow(await getScope(), NOMOR_TABLE, 'cs', id))) await deleteNomorRow(id);
  refresh();
}

/**
 * Salin status terakhir tiap nomor ke satu tanggal (nomor yang terakhir dicatat dalam 7 hari sebelumnya dan belum ada di tanggal itu),
 * supaya update harian tinggal mengubah yang berbeda.
 */
export async function copyLatestToDay(tanggal: string): Promise<{ ok?: string; error?: string }> {
  const me = await requireUser();
  if (!DATE_RE.test(tanggal)) return { error: 'Tanggal tidak valid.' };
  const [allLatest, day, scope] = await Promise.all([listLatest(), findDay(tanggal), getScope()]);
  const latest = ownRows(allLatest, scope, (r) => r.cs);
  const have = new Set(day.map((r) => r.nomor));
  const rows: NomorInput[] = latest
    .filter((r) => !have.has(r.nomor) && r.tanggal < tanggal && Date.parse(tanggal) - Date.parse(r.tanggal) <= 7 * 86_400_000)
    .map((r) => ({ tanggal, nomor: r.nomor, cs: r.cs, status: r.status, metode: r.metode, jenisData: r.jenisData, produk: r.produk, jumlah: '', catatan: '' }));
  if (!rows.length) return { ok: `Tidak ada nomor yang perlu disalin ke ${formatDate(tanggal)} (semua sudah tercatat atau tidak aktif 7 hari terakhir).` };
  await upsertRows(rows, me.username);
  refresh();
  return { ok: `${rows.length} nomor disalin ke ${formatDate(tanggal)} dengan status terakhirnya. Ubah yang berbeda langsung di tabel.` };
}

export async function importNomorSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const year = Number(field(fd, 'tahun'));
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return { error: 'Isi tahun data yang ditempel.' };
  const cs = clean(csValue(await getScope(), field(fd, 'cs')), 100).toUpperCase();
  if (!cs) return { error: 'Isi nama CS pemilik tab yang ditempel.' };
  const { rows, skipped } = parseNomorSheet(field(fd, 'data'), year, cs);
  if (!rows.length) return { error: 'Tidak ada baris yang terbaca. Copy kolom Tanggal sampai Produk dari sheet, lalu tempel di sini.' };
  // Baris kembar (tanggal + nomor sama) dipakai yang terakhir.
  const unique = [...new Map(rows.map((r) => [`${r.tanggal}|${r.nomor}`, r])).values()];
  await upsertRows(unique, me.username);
  refresh();
  const dates = unique.map((r) => r.tanggal).sort();
  return {
    ok: `${unique.length} baris milik ${cs} diimpor (${formatDate(dates[0])} - ${formatDate(dates[dates.length - 1])})${skipped ? `, ${skipped} baris dilewati karena tanggal/nomor/status tidak terbaca` : ''}.`,
  };
}
