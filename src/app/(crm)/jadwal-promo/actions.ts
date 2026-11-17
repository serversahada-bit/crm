'use server';

import { refresh } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { createPromos, deletePromo, updatePromo } from '@/lib/jadwalPromo';
import { isJpProduct, JadwalPromoInput, JpProduct, VALUE_CREATION } from '@/lib/jadwalPromoForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);
const optionalInt = (raw: string) => (raw.trim() ? Math.min(parseMoney(raw), 10_000_000) : null);

/** Isian bersama (tanpa produk). Produk dibaca terpisah karena saat tambah bisa lebih dari satu. */
function readInput(fd: FormData): Omit<JadwalPromoInput, 'produk'> | string {
  const allDay = fd.get('all_day') === '1';
  const tanggal = allDay ? '' : field(fd, 'tanggal');
  if (!allDay && (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31')) return 'Tanggal mulai blast wajib diisi (atau centang Promo all day).';
  const bulan = allDay ? field(fd, 'bulan') : tanggal.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(bulan)) return 'Bulan wajib diisi.';
  const promo = clean(field(fd, 'promo'), 300);
  if (!promo) return 'Jenis / hadiah promo wajib diisi.';
  const alamat = Math.min(parseMoney(field(fd, 'alamat')), 1_000_000);
  const box = Math.min(parseMoney(field(fd, 'box')), 10_000_000);
  return {
    bulan,
    tanggal,
    promo,
    program: clean(field(fd, 'program'), 200),
    peruntukan: clean(field(fd, 'peruntukan'), 300),
    dataBulan: clean(field(fd, 'data_bulan'), 100),
    keterangan: clean(field(fd, 'keterangan'), 500),
    jadwalDesain: clean(field(fd, 'jadwal_desain'), 200),
    jumlahBonus: optionalInt(field(fd, 'jumlah_bonus')),
    sisaBonus: optionalInt(field(fd, 'sisa_bonus')),
    alamat,
    box,
    valueCreation: VALUE_CREATION.filter((v) => fd.getAll('value_creation').includes(v)),
    evaluasi: clean(field(fd, 'evaluasi'), 500),
  };
}

/** Tambah (bisa untuk beberapa produk sekaligus) atau ubah (dengan id, satu produk). */
export async function saveJadwalPromo(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const input = readInput(fd);
  if (typeof input === 'string') return { error: input };
  const produk = [...new Set(fd.getAll('produk').map(String))].filter(isJpProduct) as JpProduct[];
  if (!produk.length) return { error: 'Pilih minimal satu produk.' };
  const id = Number(field(fd, 'id'));
  if (Number.isInteger(id) && id > 0) {
    if (!(await updatePromo(id, { ...input, produk: produk[0] }, me.username))) return { error: 'Data ini sudah dihapus. Tutup popup lalu tambah ulang.' };
  } else await createPromos(produk.map((p) => ({ ...input, produk: p })), me.username);
  refresh();
  return { ok: `Promo "${input.promo.slice(0, 40)}" tersimpan${produk.length > 1 ? ` untuk ${produk.length} produk` : ''}.` };
}

export async function deleteJadwalPromoAction(fd: FormData) {
  await requireUser();
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id <= 0) return;
  await deletePromo(id);
  refresh();
}
