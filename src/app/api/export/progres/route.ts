import type { NextRequest } from 'next/server';
import { currentOwnFilter } from '@/lib/scope';
import { getCurrentUser } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import { progresReport, progresSheets } from '@/lib/progresOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';
import { readRange, thisMonth } from '@/lib/range';
import { todayWib } from '@/lib/laporanOtomatis';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const sp = request.nextUrl.searchParams;
  const r = await progresReport(await getDataset(), readRange(Object.fromEntries(sp), thisMonth(todayWib())), sp.get('tim') ?? '', sp.get('produk') ?? '', await currentOwnFilter());

  const file = await buildXlsxBook(progresSheets(r));
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="progres-cs-${r.month}${r.tim ? `-${r.tim}` : ''}.xlsx"`,
    },
  });
}
