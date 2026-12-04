import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import { blastReport, blastReportSheet, monthParam, REPORT_PRODUCTS } from '@/lib/laporanOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const sp = request.nextUrl.searchParams;
  const bulan = monthParam(sp.get('bulan') ?? '');
  const produk = REPORT_PRODUCTS.some((p) => p.code === sp.get('produk')) ? sp.get('produk')! : '';

  const file = await buildXlsxBook([blastReportSheet(await blastReport(await getDataset(), bulan, produk))]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="performa-blast-${bulan}${produk ? `-${produk}` : ''}.xlsx"`,
    },
  });
}
