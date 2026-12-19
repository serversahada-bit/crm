import type { NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { documentBlocks, finalReport, getFinalNote, monthPeriod, rangePeriod, weekPeriod } from '@/lib/dataFinal';
import { getDataset } from '@/lib/dataset';
import { buildDocx } from '@/lib/docx';
import { todayWib } from '@/lib/laporanOtomatis';
import { isAdminRole } from '@/lib/roles';

/** File Word laporan Data Final (mingguan: ?jenis=mingguan&tanggal=YYYY-MM-DD, bulanan: ?jenis=bulanan&bulan=YYYY-MM). */
export async function GET(request: NextRequest) {
  const me = await getCurrentUser();
  if (!me) return new Response('Belum login', { status: 401 });
  if (!isAdminRole(me.role)) return new Response('Khusus admin', { status: 403 });
  const q = request.nextUrl.searchParams;
  const today = todayWib();
  const jenis = q.get('jenis');
  const tanggal = q.get('tanggal') ?? '';
  const bulan = q.get('bulan') ?? '';
  let period;
  if (jenis === 'mingguan' && /^\d{4}-\d{2}-\d{2}$/.test(tanggal)) period = weekPeriod(tanggal, today);
  else if (jenis === 'bulanan' && /^\d{4}-\d{2}$/.test(bulan)) period = monthPeriod(bulan, today);
  else if (jenis === 'rentang' && /^\d{4}-\d{2}-\d{2}$/.test(q.get('dari') ?? '') && /^\d{4}-\d{2}-\d{2}$/.test(q.get('sampai') ?? ''))
    period = rangePeriod(q.get('dari')!, q.get('sampai')!, today);
  else return new Response('Parameter periode tidak valid', { status: 400 });

  const [report, note] = await Promise.all([getDataset().then((ds) => finalReport(ds, period)), getFinalNote(period.key)]);
  const title = `Laporan ${jenis === 'mingguan' ? 'Mingguan' : jenis === 'bulanan' ? 'Bulanan' : 'Periode'} Tim CRM`;
  const file = await buildDocx(documentBlocks(report, note.text, me.nama || me.username), { title, author: me.nama || me.username });
  const name =
    jenis === 'mingguan'
      ? `laporan-mingguan-crm-${period.from}_${period.fullTo}.docx`
      : jenis === 'bulanan'
        ? `laporan-bulanan-crm-${bulan}.docx`
        : `laporan-crm-${period.from}_${period.fullTo}.docx`;
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${name}"`,
    },
  });
}
