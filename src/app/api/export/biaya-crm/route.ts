import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import { costReport, costReportSheets, monthParam } from '@/lib/laporanOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const bulan = monthParam(request.nextUrl.searchParams.get('bulan') ?? '');

  const file = await buildXlsxBook(costReportSheets(await costReport(await getDataset(), bulan)));
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="biaya-crm-${bulan}.xlsx"`,
    },
  });
}
