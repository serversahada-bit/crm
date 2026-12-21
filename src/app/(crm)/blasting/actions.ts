'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireUser } from '@/lib/auth';
import { BLAST_TABLE, BlastInput, createBlast, deleteBlast, updateBlast } from '@/lib/blasting';
import { csValue, getScope, NOT_OWN, ownsRow } from '@/lib/scope';
import { isBlastProduct, isBlastType, TIME_RE } from '@/lib/blastingForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field } from '@/lib/userForm';
import { toFormData } from '@/lib/sheetCells';

// Admin / SPV / Koordinator boleh mengubah semua baris; CS hanya barisnya sendiri dan nama CS selalu namanya.

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').slice(0, max);

function readInput(fd: FormData): BlastInput | string {
  const tanggal = field(fd, 'tanggal');
  if (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31') return 'Tanggal wajib diisi.';
  const cs = clean(field(fd, 'cs'), 100).toUpperCase();
  if (!cs) return 'Nama CS wajib diisi.';
  const tipe = field(fd, 'tipe');
  if (!isBlastType(tipe)) return 'Pilih tipe blasting.';
  const ritme = tipe === 'Ritme' ? clean(field(fd, 'ritme'), 50) : '';
  const produk = field(fd, 'produk');
  if (!isBlastProduct(produk)) return 'Pilih produk.';
  const data = clean(field(fd, 'data'), 200);
  if (!data) return 'Data (segmen yang di-blast) wajib diisi, mis. RO 1 UP SEPT.';

  const mulai = field(fd, 'mulai');
  const selesai = field(fd, 'selesai');
  if ((mulai && !TIME_RE.test(mulai)) || (selesai && !TIME_RE.test(selesai))) return 'Format jam tidak valid.';
  if (mulai && selesai && selesai < mulai) return 'Jam selesai tidak boleh sebelum jam mulai.';

  const jumlah = Math.min(parseMoney(field(fd, 'jumlah')), 1_000_000);
  const terblast = Math.min(parseMoney(field(fd, 'terblast')), 1_000_000);
  if (jumlah > 0 && terblast > jumlah) return 'Data ter-blast tidak boleh lebih dari jumlah data.';

  return {
    tanggal,
    cs,
    tipe,
    ritme,
    produk,
    data,
    mulai,
    selesai,
    jumlah,
    terblast,
    nomorWa: clean(field(fd, 'nomor_wa'), 50).toUpperCase(),
    feedback: clean(field(fd, 'feedback'), 500),
  };
}

/** Simpan satu baris tabel jadwal blasting: tambah (id null) atau ubah. Isian memakai nama field form lama. */
export async function saveBlastRow(id: number | null, values: Record<string, string>): Promise<{ id?: number; error?: string }> {
  const me = await requireUser();
  const scope = await getScope();
  if (id && !(await ownsRow(scope, BLAST_TABLE, 'cs', id))) return { error: NOT_OWN };
  const input = readInput(toFormData({ ...values, cs: csValue(scope, values.cs ?? '') }));
  if (typeof input === 'string') return { error: input };
  if (id) {
    if (!(await updateBlast(id, input, me.username))) return { error: 'Data ini sudah dihapus orang lain. Muat ulang halaman.' };
    refresh();
    return { id };
  }
  // __token = tiket baris baru dari browser: kiriman ulang (koneksi putus) tidak membuat baris dobel.
  const newId = await saveOnce(values.__token, () => createBlast(input, me.username), (rid) => updateBlast(rid, input, me.username));
  refresh();
  return { id: newId };
}

export async function deleteBlastRow(id: number): Promise<void> {
  await requireUser();
  if (Number.isInteger(id) && id > 0 && (await ownsRow(await getScope(), BLAST_TABLE, 'cs', id))) await deleteBlast(id);
  refresh();
}
