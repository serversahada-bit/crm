'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { BlastInput, createBlast, deleteBlast, updateBlast } from '@/lib/blasting';
import { blastProductLabel, isBlastProduct, isBlastType, TIME_RE } from '@/lib/blastingForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';
import { formatDate } from '@/utils/formatters';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').slice(0, max);

function readId(fd: FormData): number {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : 0;
}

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

/** Tambah (tanpa id) atau ubah (dengan id) satu kegiatan blasting. */
export async function saveBlast(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const input = readInput(fd);
  if (typeof input === 'string') return { error: input };
  const id = readId(fd);
  if (id && !(await updateBlast(id, input, me.username))) return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  if (!id) await createBlast(input, me.username);
  refresh();
  return { ok: `Blast ${input.cs} - ${blastProductLabel(input.produk)} ${formatDate(input.tanggal)} tersimpan.` };
}

export async function deleteBlastAction(fd: FormData) {
  await requireUser();
  const id = readId(fd);
  if (!id) return;
  await deleteBlast(id);
  refresh();
}
