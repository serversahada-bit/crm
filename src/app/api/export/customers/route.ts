import type { NextRequest } from 'next/server';
import { getScopedView } from '@/lib/scope';
import { getView } from '@/lib/dataset';
import { filterCustomers, readCustomerFilters } from '@/lib/customerQuery';
import { CUSTOMER_SOURCES, DEFAULT_PRODUCT_FILTER, PRODUCT_LABEL, waLink } from '@/lib/normalize';
import { SEGMENT_BY_ID } from '@/lib/rfm';
import { buildXlsx, XlsxColumn } from '@/lib/xlsx';
import { noteSummaries } from '@/lib/customerNotes';

const COLUMNS: XlsxColumn[] = [
  { header: 'Nama', width: 26 },
  { header: 'No HP', width: 16 },
  { header: 'Link WA', width: 28 },
  { header: 'Kota', width: 20 },
  { header: 'Provinsi', width: 18 },
  { header: 'Pertama Beli', width: 12 },
  { header: 'Terakhir Beli', width: 12 },
  { header: 'Order Terakhir (Semua Produk)', width: 14 },
  { header: 'Produk Order Terakhir', width: 18 },
  { header: 'Hari Sejak Order Terakhir' },
  { header: 'Jumlah Order' },
  { header: 'Jumlah RO' },
  { header: 'Total Qty' },
  { header: 'Total Belanja', width: 14, money: true },
  { header: 'Rata2 Jarak Order (hari)' },
  { header: 'Produk Terakhir', width: 18 },
  { header: 'Produk Pernah Dibeli', width: 34 },
  { header: 'CS Terakhir', width: 16 },
  { header: 'CRM', width: 16 },
  { header: 'Channel Pertama', width: 20 },
  { header: 'Sumber', width: 16 },
  { header: 'Jumlah Retur' },
  { header: 'R', width: 5 },
  { header: 'F', width: 5 },
  { header: 'M', width: 5 },
  { header: 'Segmen', width: 18 },
  { header: 'Status', width: 8 },
  { header: 'Jumlah Catatan' },
  { header: 'Catatan Terbaru', width: 40 },
];

export async function GET(request: NextRequest) {
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const produk = sp.produk || DEFAULT_PRODUCT_FILTER;
  const { view } = await getScopedView(produk, sp.periode ?? '');
  // Produk yang pernah dibeli dihitung dari semua order, bukan hanya produk yang sedang difilter.
  const all = (await getView('all')).view;
  // Order terakhir dari semua produk & semua tahun: segmen RFM per produk / per tahun bisa berisi customer
  // yang sebenarnya baru beli produk lain atau beli lagi di tahun berikutnya. Dicek dulu sebelum blast.
  const latestOf = (phone: string) => all.byPhone.get(phone);
  const notes = await noteSummaries();
  const rows = filterCustomers(view, readCustomerFilters(sp), notes).map((c) => [
    c.name,
    c.phone, // tanpa +, spasi, atau -; disimpan sebagai teks agar tidak jadi 6,28E+12 di Excel
    waLink(c.phone),
    c.kota,
    c.provinsi,
    c.firstDate,
    c.lastDate,
    latestOf(c.phone)?.lastDate ?? c.lastDate,
    PRODUCT_LABEL[latestOf(c.phone)?.lastProduct ?? c.lastProduct],
    c.recency,
    c.orders,
    c.ro,
    c.qty,
    c.spend,
    c.avgInterval,
    PRODUCT_LABEL[c.lastProduct],
    (all.byPhone.get(c.phone)?.products ?? c.products).map((p) => PRODUCT_LABEL[p]).join(', '),
    c.lastCs,
    c.crm,
    c.firstChannel,
    CUSTOMER_SOURCES.find((s) => s.value === c.source)?.label ?? '',
    c.returs,
    c.r,
    c.f,
    c.m,
    SEGMENT_BY_ID[c.segment].label,
    c.status,
    notes.get(c.phone)?.count ?? 0,
    notes.get(c.phone)?.last ?? '',
  ]);

  const file = await buildXlsx('Customer', COLUMNS, rows);
  const filename = `customer-${produk}${view.year ? `-rfm${view.year}` : ''}-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())}.xlsx`;
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}
