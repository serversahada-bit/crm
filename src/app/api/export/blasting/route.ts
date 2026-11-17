import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { blastingSheet } from '@/lib/laporan';
import { listMonth } from '@/lib/blasting';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const bulan = request.nextUrl.searchParams.get('bulan') ?? '';
  if (!/^\d{4}-\d{2}$/.test(bulan)) return new Response('Parameter bulan harus YYYY-MM', { status: 400 });

  const file = await buildXlsxBook([blastingSheet(await listMonth(bulan))]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="jadwal-blasting-${bulan}.xlsx"`,
    },
  });
}
