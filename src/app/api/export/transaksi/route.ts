import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getDataset } from '@/lib/dataset';
import { DATE_RE } from '@/lib/promoForm';
import { EXPORT_MAX_DAYS, transaksiSheet } from '@/lib/transaksi';
import { buildXlsxBook } from '@/lib/xlsx';
import { getScope, ownPhones } from '@/lib/scope';

/** Export Riwayat Transaksi: ?dari=YYYY-MM-DD&sampai=YYYY-MM-DD[&status=...][&q=...], filter sama dengan halaman. */
export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const sp = request.nextUrl.searchParams;
  const dari = sp.get('dari') ?? '';
  const sampai = sp.get('sampai') ?? '';
  if (!DATE_RE.test(dari) || !DATE_RE.test(sampai)) return new Response('Tanggal "dari" dan "sampai" wajib diisi (YYYY-MM-DD).', { status: 400 });
  if (dari > sampai) return new Response('Tanggal "dari" tidak boleh setelah tanggal "sampai".', { status: 400 });
  const days = (Date.parse(sampai) - Date.parse(dari)) / 86_400_000 + 1;
  if (!(days <= EXPORT_MAX_DAYS)) return new Response(`Rentang tanggal export maksimal ${EXPORT_MAX_DAYS} hari.`, { status: 400 });

  const ds = await getDataset();
  const scope = await getScope();
  const phones = await ownPhones(scope);
  const sheet = await transaksiSheet(ds, {
    q: (sp.get('q') ?? '').trim(),
    dari,
    sampai,
    status: sp.get('status') ?? '',
    own: phones ? { key: scope.key, phones } : null,
  });
  const file = await buildXlsxBook([sheet]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="transaksi-${dari}_${sampai}.xlsx"`,
    },
  });
}
