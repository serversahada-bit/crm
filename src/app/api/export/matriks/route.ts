import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { isAdminRole } from '@/lib/roles';
import { matriksSheets } from '@/lib/laporan';
import { listMonth } from '@/lib/matriks';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return new Response('Belum login', { status: 401 });
  if (!isAdminRole(me.role)) return new Response('Khusus Admin / SPV / Koordinator', { status: 403 });
  const bulan = request.nextUrl.searchParams.get('bulan') ?? '';
  if (!/^\d{4}-\d{2}$/.test(bulan)) return new Response('Parameter bulan harus YYYY-MM', { status: 400 });

  const file = await buildXlsxBook(matriksSheets(await listMonth(bulan)));
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="matriks-kpi-${bulan}.xlsx"`,
    },
  });
}
