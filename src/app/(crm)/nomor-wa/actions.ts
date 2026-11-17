'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { deleteNomorRow, findDay, replaceDay, upsertRows } from '@/lib/nomorWa';
import { isNomorProduct, isNomorStatus, NomorInput, NomorRecord, parseNomorSheet } from '@/lib/nomorWaForm';
import { DATE_RE } from '@/lib/promoForm';
import { normalizePhone } from '@/lib/responForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Isi status yang sudah tersimpan untuk satu tanggal (dipakai popup update harian saat tanggal diganti). */
export async function loadNomorDay(tanggal: string): Promise<NomorRecord[]> {
  await requireUser();
  return DATE_RE.test(tanggal) ? findDay(tanggal) : [];
}

/**
 * Simpan status semua nomor untuk satu tanggal. Field per baris: nomor_i, cs_i, status_i, metode_i, jenis_i, produk_i,
 * jumlah_i, catatan_i, pakai_i (dicentang = dicatat). Nomor yang tidak dicentang dihapus dari tanggal itu.
 */
export async function saveNomorDay(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return { error: 'Tanggal wajib diisi.' };
  const count = Math.min(Number(field(fd, 'rows')) || 0, 200);
  const rows: NomorInput[] = [];
  for (let i = 0; i < count; i++) {
    if (fd.get(`pakai_${i}`) !== '1') continue;
    const raw = field(fd, `nomor_${i}`);
    if (!raw) continue;
    const nomor = normalizePhone(raw);
    if (nomor.length < 9 || nomor.length > 15) return { error: `Nomor "${raw}" tidak valid (9-15 angka).` };
    if (rows.some((r) => r.nomor === nomor)) return { error: `Nomor ${nomor} diisi dua kali.` };
    const status = field(fd, `status_${i}`);
    if (!isNomorStatus(status)) return { error: `Pilih status untuk nomor ${nomor}.` };
    const produk = field(fd, `produk_${i}`);
    if (!isNomorProduct(produk)) return { error: `Pilih produk untuk nomor ${nomor}.` };
    rows.push({
      tanggal,
      nomor,
      cs: clean(field(fd, `cs_${i}`), 100).toUpperCase(),
      status,
      metode: clean(field(fd, `metode_${i}`), 50),
      jenisData: clean(field(fd, `jenis_${i}`), 100),
      produk,
      jumlah: clean(field(fd, `jumlah_${i}`), 100),
      catatan: clean(field(fd, `catatan_${i}`), 300),
    });
  }
  if (!rows.length) return { error: 'Centang minimal satu nomor yang dicatat.' };
  await replaceDay(tanggal, rows, me.username);
  refresh();
  return { ok: `Status ${rows.length} nomor tanggal ${formatDate(tanggal)} tersimpan.` };
}

export async function deleteNomorAction(fd: FormData) {
  await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deleteNomorRow(id);
  refresh();
}

export async function importNomorSheet(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const year = Number(field(fd, 'tahun'));
  if (!Number.isInteger(year) || year < 2020 || year > 2100) return { error: 'Isi tahun data yang ditempel.' };
  const cs = clean(field(fd, 'cs'), 100).toUpperCase();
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
