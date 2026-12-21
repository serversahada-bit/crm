'use server';

import { refresh } from 'next/cache';
import { saveOnce } from '@/lib/simpanSekali';
import { requireUser } from '@/lib/auth';
import { createPromo, deletePromo, replaceMonths, updatePromo } from '@/lib/jadwalPromo';
import { parseJadwalPromoRows } from '@/lib/jadwalPromoImport';
import { readUploadRows } from '@/lib/xlsxRead';
import { isJpProduct, JadwalPromoInput, VALUE_CREATION } from '@/lib/jadwalPromoForm';
import { DATE_RE, parseMoney } from '@/lib/promoForm';
import { field, FormState } from '@/lib/userForm';

// Sementara semua user yang login boleh menambah, mengubah, dan menghapus; pembatasan per role menyusul.

const clean = (s: string, max: number) => s.replace(/[ \t]+/g, ' ').trim().slice(0, max);
const optionalInt = (raw: string) => (raw.trim() ? Math.min(parseMoney(raw), 10_000_000) : null);

export interface PromoRowInput {
  id: number | null;
  token?: string; // tiket baris baru (anti dobel saat dikirim ulang)
  bulan: string; // "YYYY-MM"
  tanggal: string; // "YYYY-MM-DD", '' = promo all day
  produk: string;
  promo: string;
  program: string;
  peruntukan: string;
  dataBulan: string;
  keterangan: string;
  jadwalDesain: string;
  jumlahBonus: string; // seperti diketik, '' = kosong
  sisaBonus: string;
  alamat: string;
  box: string;
  valueCreation: string[];
  evaluasi: string;
}

/** Simpan satu baris tabel jadwal promo: tambah (id null) atau ubah. */
export async function savePromoRow(row: PromoRowInput): Promise<{ id?: number; error?: string }> {
  const me = await requireUser();
  const tanggal = row.tanggal;
  if (tanggal && (!DATE_RE.test(tanggal) || tanggal < '2020-01-01' || tanggal > '2100-12-31')) return { error: 'Tanggal mulai blast tidak valid.' };
  const bulan = tanggal ? tanggal.slice(0, 7) : row.bulan;
  if (!/^\d{4}-\d{2}$/.test(bulan)) return { error: 'Bulan tidak valid.' };
  if (!isJpProduct(row.produk)) return { error: 'Pilih produk.' };
  const promo = clean(row.promo, 300);
  if (!promo) return { error: 'Jenis / hadiah promo wajib diisi.' };
  const input: JadwalPromoInput = {
    bulan,
    tanggal,
    produk: row.produk,
    promo,
    program: clean(row.program, 200),
    peruntukan: clean(row.peruntukan, 300),
    dataBulan: clean(row.dataBulan, 100),
    keterangan: clean(row.keterangan, 500),
    jadwalDesain: clean(row.jadwalDesain, 200),
    jumlahBonus: optionalInt(row.jumlahBonus),
    sisaBonus: optionalInt(row.sisaBonus),
    alamat: Math.min(parseMoney(row.alamat), 1_000_000),
    box: Math.min(parseMoney(row.box), 10_000_000),
    valueCreation: VALUE_CREATION.filter((v) => row.valueCreation.includes(v)),
    evaluasi: clean(row.evaluasi, 500),
  };
  if (row.id) {
    if (!(await updatePromo(row.id, input, me.username))) return { error: 'Data ini sudah dihapus orang lain. Muat ulang halaman.' };
    refresh();
    return { id: row.id };
  }
  const id = await saveOnce(row.token, () => createPromo(input, me.username), (rid) => updatePromo(rid, input, me.username));
  refresh();
  return { id };
}

export async function deletePromoRow(id: number): Promise<void> {
  await requireUser();
  if (Number.isInteger(id) && id > 0) await deletePromo(id);
  refresh();
}

/** Upload file Excel / CSV jadwal promo. Bulan yang ada di file diganti seluruhnya dengan isi file. */
export async function uploadJadwalPromo(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const file = fd.get('file');
  if (!(file instanceof File) || file.size === 0) return { error: 'Pilih file Excel (.xlsx) atau CSV.' };
  if (file.size > 5 * 1024 * 1024) return { error: 'File terlalu besar (maks. 5 MB).' };
  const bulan = field(fd, 'bulan');
  let parsed;
  try {
    parsed = parseJadwalPromoRows(await readUploadRows(file), /^\d{4}-\d{2}$/.test(bulan) ? bulan : '');
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'File tidak bisa dibaca.' };
  }
  if (!parsed.rows.length) return { error: parsed.skipped[0] ?? 'Tidak ada promo yang terbaca di file.' };
  await replaceMonths(parsed.months, parsed.rows, me.username);
  refresh();
  const months = parsed.months.map((m) => formatMonth(m)).join(', ');
  return {
    ok:
      `${parsed.rows.length} promo (per produk) untuk ${months} tersimpan, menggantikan isi bulan tsb.` +
      (parsed.skipped.length ? ` ${parsed.skipped.length} baris dilewati: ${parsed.skipped.slice(0, 3).join(' ')}` : ''),
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const formatMonth = (m: string) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
