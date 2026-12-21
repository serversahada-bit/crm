import type { NextRequest } from 'next/server';
import { currentOwnFilter } from '@/lib/scope';
import { getCurrentUser } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import { blastReport, blastReportSheet, rangeLabel, todayWib, REPORT_PRODUCTS } from '@/lib/laporanOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';
import { readRange, thisMonth } from '@/lib/range';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const sp = request.nextUrl.searchParams;
  const range = readRange(Object.fromEntries(sp), thisMonth(todayWib()));
  const bulan = rangeLabel(range);
  const produk = REPORT_PRODUCTS.some((p) => p.code === sp.get('produk')) ? sp.get('produk')! : '';

  const file = await buildXlsxBook([blastReportSheet(await blastReport(await getDataset(), range, produk, await currentOwnFilter()))]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="performa-blast-${bulan}${produk ? `-${produk}` : ''}.xlsx"`,
    },
  });
}
