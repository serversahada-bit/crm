import { Suspense } from 'react';
import { Ban, CheckCircle2, Moon, TriangleAlert } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listLatest, listMonth } from '@/lib/nomorWa';
import { countStatus } from '@/lib/nomorWaForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { NomorWaManager } from '@/components/NomorWaForms';
import { formatDate, formatNumber } from '@/utils/formatters';

export default function NomorWaPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Update Nomor CRM"
        description="Status harian nomor WA CRM (Aktif, Dibatasi, Terblokir, Resting) beserta metode, jenis data, dan produknya."
      />
      <Suspense fallback={<LoadingBlock label="Memuat status nomor..." />}>
        <NomorWa searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function NomorWa({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const [records, latest] = await Promise.all([listMonth(month), listLatest()]);
  // Kartu ringkasan = status pada tanggal terakhir yang terisi di bulan ini.
  const lastDate = records.length ? records[records.length - 1].tanggal : null;
  const lastDay = countStatus(records.filter((r) => r.tanggal === lastDate));
  const hint = lastDate ? `per ${formatDate(lastDate)}` : 'belum ada data bulan ini';

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Nomor Aktif" value={formatNumber(lastDay.Aktif)} hint={hint} icon={CheckCircle2} tone="emerald" />
        <Kpi label="Dibatasi" value={formatNumber(lastDay.Dibatasi)} hint={hint} icon={TriangleAlert} tone="amber" />
        <Kpi label="Terblokir" value={formatNumber(lastDay.Terblokir)} hint={hint} icon={Ban} tone="purple" />
        <Kpi label="Resting" value={formatNumber(lastDay.Resting)} hint={hint} icon={Moon} />
      </div>
      <NomorWaManager month={month} records={records} latest={latest} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
