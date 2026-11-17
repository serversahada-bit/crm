import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { pertumbuhanSheet } from '@/lib/laporan';
import { listYear } from '@/lib/pertumbuhan';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const tahun = Number(request.nextUrl.searchParams.get('tahun'));
  if (!Number.isInteger(tahun) || tahun < 2020 || tahun > 2100) return new Response('Parameter tahun harus YYYY', { status: 400 });

  const file = await buildXlsxBook([pertumbuhanSheet(await listYear(tahun), tahun)]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="pertumbuhan-tim-crm-${tahun}.xlsx"`,
    },
  });
}
