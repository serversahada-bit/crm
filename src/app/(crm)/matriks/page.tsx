import { Suspense } from 'react';
import { CheckCheck, ClipboardList, Hourglass, Layers } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth } from '@/lib/matriks';
import { DIVISI } from '@/lib/matriksForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { MatriksManager } from '@/components/MatriksForms';
import { formatNumber } from '@/utils/formatters';

export default function MatriksPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Matriks KPI"
        description="Matriks bulanan per divisi: poin penilaian, norm (target), result, argument, dan koreksi."
      />
      <Suspense fallback={<LoadingBlock label="Memuat matriks..." />}>
        <Matriks searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Matriks({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (bulan berjalan)
  const sp = await searchParams;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const records = await listMonth(month);
  const withResult = records.filter((r) => r.result).length;
  const divisiFilled = new Set(records.map((r) => r.divisi)).size;

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Poin Matriks" value={formatNumber(records.length)} hint="semua divisi bulan ini" icon={ClipboardList} />
        <Kpi label="Sudah Ada Result" value={formatNumber(withResult)} icon={CheckCheck} tone="emerald" />
        <Kpi label="Belum Diisi" value={formatNumber(records.length - withResult)} hint="result masih kosong" icon={Hourglass} tone="amber" />
        <Kpi label="Divisi Terisi" value={`${divisiFilled} / ${DIVISI.length}`} icon={Layers} tone="purple" />
      </div>
      <MatriksManager month={month} records={records} />
    </>
  );
}
