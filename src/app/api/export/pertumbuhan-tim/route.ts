import type { NextRequest } from 'next/server';
import { getScope } from '@/lib/scope';
import { getCurrentUser } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import { growthReport, growthSheet, scopeGrowth, teamProgressSheet } from '@/lib/pertumbuhanOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const tahun = Number(request.nextUrl.searchParams.get('tahun'));
  if (!Number.isInteger(tahun) || tahun < 2023 || tahun > 2100) return new Response('Parameter tahun tidak valid', { status: 400 });

  const growthAll = await growthReport(await getDataset(), tahun);
  const scope = await getScope();
  const report = scope.all ? growthAll : scopeGrowth(growthAll, scope.key); // CS: hanya baris dia
  const file = await buildXlsxBook([teamProgressSheet(report), growthSheet(report)]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="pertumbuhan-tim-crm-${tahun}.xlsx"`,
    },
  });
}
