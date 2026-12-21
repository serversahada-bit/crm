import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { jadwalPromoSheet } from '@/lib/laporan';
import { listRangeDates } from '@/lib/jadwalPromo';
import { readRange, thisMonth } from '@/lib/range';
import { todayWib } from '@/lib/laporanOtomatis';
import { buildXlsxBook } from '@/lib/xlsx';
import { TEMPLATE_HEADERS } from '@/lib/jadwalPromoImport';

export async function GET(request: NextRequest) {
  if (!(await getCurrentUser())) return new Response('Belum login', { status: 401 });
  const bulan = request.nextUrl.searchParams.get('bulan') ?? '';
  if (request.nextUrl.searchParams.get('template') === '1') {
    // Template upload: judul kolom + 2 baris contoh (boleh dihapus).
    const month = /^\d{4}-\d{2}$/.test(bulan) ? bulan : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()).slice(0, 7);
    const file = await buildXlsxBook([
      {
        name: 'Jadwal Promo',
        columns: TEMPLATE_HEADERS.map((header) => ({ header, width: header.length > 14 ? 28 : 16 })),
        rows: [
          [`${month}-05`, 'Gamamilk, Gamamilk Premium', 'Beli 3 gratis 1 toples', 'Promo RO', 'RO 1 data bulan lalu', 'RO 1 Sep', '', `${month}-01`, 100, null, 'Ekonomis/Moneter'],
          ['All day', 'Gamamilk Plus', 'Free ongkir se-Jawa', 'Promo bulanan', 'Semua customer aktif', '', 'Berlaku sebulan', '', null, null, 'Ekonomis/Moneter, Fungsi'],
        ],
      },
    ]);
    return new Response(new Uint8Array(file), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="template-jadwal-promo-crm.xlsx"',
      },
    });
  }
  // Rentang ?dari&sampai (tautan lama ?bulan=YYYY-MM tetap dikenali); tanpa keduanya = bulan berjalan.
  const r = readRange(Object.fromEntries(request.nextUrl.searchParams), thisMonth(todayWib()));

  const file = await buildXlsxBook([jadwalPromoSheet(await listRangeDates(r.dari, r.sampai))]);
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="jadwal-promo-crm-${r.dari}_${r.sampai}.xlsx"`,
    },
  });
}
