import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { nomorSheet } from '@/lib/laporan';
import { listRange } from '@/lib/nomorWa';
import { getScope, ownRows } from '@/lib/scope';
import { readRange, thisMonth } from '@/lib/range';
import { todayWib } from '@/lib/laporanOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  // Rentang ?dari&sampai (tautan lama ?bulan=YYYY-MM tetap dikenali); tanpa keduanya = bulan berjalan.
  const r = readRange(Object.fromEntries(request.nextUrl.searchParams), thisMonth(todayWib()));

  const file = await buildXlsxBook([nomorSheet(ownRows(await listRange(r.dari, r.sampai), await getScope(), (x) => x.cs))]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="update-nomor-crm-${r.dari}_${r.sampai}.xlsx"`,
    },
  });
}
