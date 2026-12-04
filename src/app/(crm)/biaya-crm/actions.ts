'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { addCost, deleteCost, isCostCategory } from '@/lib/biayaLain';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate, formatRupiah } from '@/utils/formatters';

// Hanya biaya di luar data transaksi yang dicatat manual (Qontak, toples, gelas, Google Drive, pulsa, dll.).

export async function addCostAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return { error: 'Tanggal wajib diisi.' };
  const kategori = field(fd, 'kategori');
  if (!isCostCategory(kategori)) return { error: 'Pilih kategori biaya.' };
  const jumlah = Math.min(parseMoney(field(fd, 'jumlah')), 10_000_000_000);
  if (!jumlah) return { error: 'Jumlah biaya wajib diisi.' };
  const keterangan = field(fd, 'keterangan').replace(/\s+/g, ' ').slice(0, 300);
  await addCost({ tanggal, kategori, jumlah, keterangan }, me.username);
  refresh();
  return { ok: `${kategori} ${formatRupiah(jumlah)} (${formatDate(tanggal)}) tersimpan.` };
}

export async function deleteCostAction(fd: FormData) {
  await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deleteCost(id);
  refresh();
}
