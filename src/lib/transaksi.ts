// Filter & isi baris Riwayat Transaksi (tabel data_transaksi), dipakai halaman /transaksi dan export Excel-nya.
import type { RowDataPacket } from 'mysql2';
import { START_DATE } from './config';
import type { Dataset } from './dataset';
import { sourcePool } from './db';
import {
  BUNDLE_COLUMNS_SQL,
  classifyChannel,
  classifyProduct,
  isCancelled,
  MARKETPLACE_SQL,
  normalizePhone,
  parseQty,
  parseRupiah,
  productLabelOf,
  splitBundle,
} from './normalize';
import type { XlsxSheet } from './xlsx';

const CANCEL_SQL = "(status REGEXP 'batal|cancel|return|retur|gagal|lost by')";

/** Rentang export maksimal (hari), supaya file tidak terlalu besar. */
export const EXPORT_MAX_DAYS = 92;

export interface TransaksiFilter {
  q: string;
  dari: string; // "YYYY-MM-DD" atau ''
  sampai: string; // "YYYY-MM-DD" atau ''
  status: string; // '' | 'valid' | 'batal' | 'retur'
  /** CS (bukan admin): hanya order yang dia layani (kunci nama CS) atau milik customer pegangannya (no. HP). */
  own?: { key: string; phones: Set<string> } | null;
}

/** Id baris order customer pegangan CS (dibatasi supaya query tetap ringan). */
function ownRowIds(ds: Dataset, phones: Set<string>): number[] {
  const ids: number[] = [];
  for (const phone of phones) {
    const list = ds.rowIdsByPhone.get(phone);
    if (list) ids.push(...list);
    if (ids.length > 50_000) break;
  }
  return ids;
}

export function buildWhere(ds: Dataset, f: TransaksiFilter): { whereSql: string; args: unknown[] } {
  // Order marketplace (Shopee, TikTok, Lazada, Tokopedia) & data MP / TikTok bukan data CRM, jadi tidak ditampilkan.
  const where: string[] = ['time_stamp >= ?', `NOT ${MARKETPLACE_SQL}`];
  const args: unknown[] = [START_DATE];
  if (f.dari) {
    where.push('time_stamp >= ?');
    args.push(f.dari);
  }
  if (f.sampai) {
    where.push('time_stamp < DATE_ADD(?, INTERVAL 1 DAY)');
    args.push(f.sampai);
  }
  // Resi retur diambil dari memori (beberapa ribu), jauh lebih cepat daripada subquery ke tabel tracking per baris.
  const failedResi = [...ds.failedDeliveries.keys()];
  if (f.status === 'valid') {
    where.push(`NOT ${CANCEL_SQL}`);
    if (failedResi.length) {
      where.push('(resi IS NULL OR resi NOT IN (?))');
      args.push(failedResi);
    }
  }
  if (f.status === 'batal') where.push(CANCEL_SQL);
  if (f.status === 'retur') {
    where.push(failedResi.length ? 'resi IN (?)' : 'FALSE');
    if (failedResi.length) args.push(failedResi);
  }
  if (f.own) {
    // Kata pertama nama CS (sama dengan csKey): "sherly", "Sherly_fr", "SHERLY:-" cocok dengan kunci "sherly".
    const pattern = `^[^a-z]*${f.own.key}([^a-z]|$)`;
    const ids = ownRowIds(ds, f.own.phones);
    where.push(ids.length ? '(LOWER(cs) REGEXP ? OR id IN (?))' : 'LOWER(cs) REGEXP ?');
    args.push(pattern);
    if (ids.length) args.push(ids);
  }
  if (f.q) {
    const q = f.q;
    const digits = q.replace(/\D/g, '');
    if (digits.length >= 6 && digits.length === q.replace(/[\s+()-]/g, '').length) {
      // Cari no. HP lewat indeks di memori (semua format penulisan sudah diseragamkan), lalu ambil barisnya per id.
      const needle = (normalizePhone(digits) ?? digits).replace(/^62/, '').replace(/^0/, '');
      const ids: number[] = [];
      for (const [phone, list] of ds.rowIdsByPhone) if (phone.includes(needle)) ids.push(...list);
      where.push(ids.length ? '(id IN (?) OR kode_booking = ? OR resi = ?)' : '(kode_booking = ? OR resi = ?)');
      if (ids.length) args.push(ids.slice(0, 20_000));
      args.push(q, q);
    } else {
      where.push('(kode_booking = ? OR resi = ? OR first_name LIKE ?)');
      args.push(q, q, `%${q}%`);
    }
  }
  return { whereSql: where.join(' AND '), args };
}

/**
 * Untuk filter retur tanpa pencarian: id baris retur (terbaru dulu) diambil dari memori, karena daftar ribuan resi
 * di IN (...) lambat di MariaDB. null = pakai buildWhere biasa.
 */
export function returRowIds(ds: Dataset, f: TransaksiFilter): number[] | null {
  if (f.status !== 'retur' || f.q || f.own) return null; // CS: pakai buildWhere (dengan batas datanya)
  return ds.failedRows
    .filter((r) => {
      const day = r.time.slice(0, 10);
      return r.time >= START_DATE && (!f.dari || day >= f.dari) && (!f.sampai || day <= f.sampai);
    })
    .map((r) => r.id);
}

export function selectRows(whereSql: string, args: unknown[], limit: number, offset: number) {
  return sourcePool.query<RowDataPacket[]>(
    `SELECT kode_booking, resi, time_stamp, first_name, contack, kota, barang, barang_1, LEFT(isi_paket, 40) AS isi,
            jumlah, jumlah_1, ${BUNDLE_COLUMNS_SQL}, total_harga, cs, adv, LEFT(keterangan, 60) AS ket, tipe_pembayaran, LEFT(status, 40) AS status
       FROM data_transaksi WHERE ${whereSql}
      ORDER BY time_stamp DESC LIMIT ? OFFSET ?`,
    [...args, limit, offset],
  );
}

/** Label produk satu baris data_transaksi: "Gamamilk", atau "Gamamilk + Gamamilk Plus" untuk order bundling. */
export function rowProductLabel(r: RowDataPacket): string {
  const parts = splitBundle(r, parseRupiah(r.total_harga), parseQty(r.jumlah ?? r.jumlah_1));
  return productLabelOf({ product: classifyProduct(r as { barang_1: string; barang: string; isi: string; ket: string }), parts });
}

/** Baris transaksi untuk Excel, kolom sama dengan tabel di halaman (plus resi & alasan retur). */
export async function transaksiSheet(ds: Dataset, f: TransaksiFilter): Promise<XlsxSheet> {
  const ids = returRowIds(ds, f);
  const { whereSql, args } = ids ? { whereSql: ids.length ? 'id IN (?)' : 'FALSE', args: ids.length ? [ids] : [] } : buildWhere(ds, f);
  const [rows] = await selectRows(whereSql, args, 1_000_000, 0);
  return {
    name: 'Transaksi',
    columns: [
      { header: 'Tanggal', width: 19 },
      { header: 'Kode Booking', width: 16 },
      { header: 'Resi', width: 18 },
      { header: 'Nama', width: 26 },
      { header: 'No. HP', width: 16 },
      { header: 'Produk', width: 16 },
      { header: 'Qty', width: 6, money: true },
      { header: 'Total', width: 14, money: true },
      { header: 'CS', width: 12 },
      { header: 'Channel', width: 20 },
      { header: 'Kota', width: 22 },
      { header: 'Status', width: 14 },
      { header: 'Keterangan Retur', width: 30 },
    ],
    rows: rows.map((r) => {
      const retur = r.resi ? ds.failedDeliveries.get(r.resi) : undefined;
      const status = retur ? retur.kind : isCancelled(r.status) ? r.status : r.status === '1' ? 'OK' : r.status || '';
      return [
        r.time_stamp,
        r.kode_booking,
        r.resi,
        r.first_name,
        r.contack,
        rowProductLabel(r),
        r.jumlah === null || r.jumlah === '' || !Number.isFinite(Number(r.jumlah)) ? r.jumlah : Number(r.jumlah),
        parseRupiah(r.total_harga),
        r.cs,
        classifyChannel(r.ket, r.tipe_pembayaran, r.adv),
        r.kota,
        status,
        retur?.reason ?? '',
      ];
    }),
  };
}
