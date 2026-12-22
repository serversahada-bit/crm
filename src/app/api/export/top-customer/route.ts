import type { NextRequest } from 'next/server';
import { getScopedView } from '@/lib/scope';
import { todayWib } from '@/lib/laporanOtomatis';
import { CHANNEL_OPTIONS, LIMIT_OPTIONS, readTopFilters, topCustomers } from '@/lib/topCustomer';
import { PRODUCT_FILTERS, waLink } from '@/lib/normalize';
import { buildXlsxBook, XlsxColumn } from '@/lib/xlsx';

// Kolom sama dengan rekap "Top 50 Customer Pembelian" tim, ditambah link WA & kota.
const COLUMNS: XlsxColumn[] = [
  { header: 'Peringkat', width: 9 },
  { header: 'No Hp', width: 16 },
  { header: 'Nama', width: 28 },
  { header: 'Nama CS', width: 14 },
  { header: 'Jumlah Transaksi' },
  { header: 'Hari Beli' },
  { header: 'Total Box' },
  { header: 'Total Pembayaran', width: 16, money: true },
  { header: 'Provinsi', width: 20 },
  { header: 'Kota', width: 20 },
  { header: 'Transaksi Pertama (Periode)', width: 14 },
  { header: 'Transaksi Terakhir', width: 14 },
  { header: 'Customer Sejak', width: 14 },
  { header: 'Link WA', width: 28 },
];

export async function GET(request: NextRequest) {
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const f = readTopFilters(sp, todayWib());
  const { ds, view } = await getScopedView(f.produk);
  const { list, summary, filteredCount, listTotal } = topCustomers(view, f);
  const label = (opts: { value: string; label: string }[], v: string) => opts.find((o) => o.value === v)?.label ?? v;

  const rows = list.map((r) => [
    r.rank,
    r.phone, // teks agar tidak jadi 6,28E+12 di Excel
    r.name,
    r.lastCs,
    r.trx,
    r.days,
    r.box,
    r.total,
    r.provinsi,
    r.kota,
    r.firstDate,
    r.lastDate,
    r.customerSince,
    waLink(r.phone),
  ]);
  const ringkasan = [
    ['Periode data', `${f.range.dari} s.d. ${f.range.sampai}`],
    ['Order terakhir yang sudah masuk sistem', ds.refDate],
    ['Produk', label(PRODUCT_FILTERS, f.produk)],
    ['Channel', label(CHANNEL_OPTIONS, f.channel)],
    ['CS terakhir', f.cs || 'Semua CS'],
    ['Jumlah transaksi', summary.trx],
    ['Jumlah customer unik (No Hp)', summary.customers],
    ['Total pembayaran semua customer', summary.total],
    ['Total box semua customer', summary.box],
    ['Jumlah customer dalam daftar', `${list.length} (${label(LIMIT_OPTIONS, f.limitKey)} dari ${filteredCount})`],
    ['Total pembayaran dalam daftar', listTotal],
    ['Dasar pemeringkatan', 'Akumulasi Total Pembayaran per No Hp di periode'],
    ['Keterangan kolom Nama CS', 'CS yang menangani transaksi customer paling terakhir di periode'],
    ['Order yang tidak dihitung', 'Batal / retur / gagal kirim, marketplace, dan order non-customer (endorse / giveaway)'],
  ];

  const file = await buildXlsxBook([
    { name: 'Top Customer', columns: COLUMNS, rows },
    { name: 'Ringkasan', columns: [{ header: 'Keterangan', width: 40 }, { header: 'Nilai', width: 50 }], rows: ringkasan },
  ]);
  const filename = `top-customer-${f.range.dari}_${f.range.sampai}-${f.channel}.xlsx`;
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
