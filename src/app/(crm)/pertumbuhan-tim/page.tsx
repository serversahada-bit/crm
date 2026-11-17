import { Suspense } from 'react';
import { Package, Target, TrendingUp, Users } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listYear } from '@/lib/pertumbuhan';
import { bulanLabel, pctCapaian, pctPertumbuhan } from '@/lib/pertumbuhanForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { PertumbuhanManager } from '@/components/PertumbuhanForms';
import { formatNumber, formatPercent } from '@/utils/formatters';

export default function PertumbuhanTimPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Pertumbuhan Tim CRM"
        description="Target vs capaian bulanan per CS (alamat & box), % capaian, % pertumbuhan dari bulan sebelumnya, CR RO 0 / RO 1, dan up selling."
      />
      <Suspense fallback={<LoadingBlock label="Memuat data pertumbuhan tim..." />}>
        <Pertumbuhan searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Pertumbuhan({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tahun berjalan)
  const sp = await searchParams;
  const nowYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format(new Date()));
  const tahunParam = Number(param(sp, 'tahun'));
  const tahun = Number.isInteger(tahunParam) && tahunParam >= 2020 && tahunParam <= 2100 ? tahunParam : nowYear;

  const records = await listYear(tahun);
  // Kartu ringkasan = bulan terakhir yang sudah ada capaiannya di tahun ini, dibanding bulan sebelumnya.
  const thisYear = records.filter((r) => r.tahun === tahun && r.capaianBox !== null);
  const lastMonth = thisYear.reduce((m, r) => Math.max(m, r.bulan), 0);
  const total = (bulan: number, y = tahun) => {
    const list = records.filter((r) => r.tahun === y && r.bulan === bulan);
    return {
      cs: list.length,
      targetBox: list.reduce((s, r) => s + (r.targetBox ?? 0), 0),
      capaianBox: list.some((r) => r.capaianBox !== null) ? list.reduce((s, r) => s + (r.capaianBox ?? 0), 0) : null,
    };
  };
  const now = lastMonth ? total(lastMonth) : null;
  const prev = lastMonth ? (lastMonth === 1 ? total(12, tahun - 1) : total(lastMonth - 1)) : null;
  const capaian = now ? pctCapaian(now) : null;
  const growth = now && prev ? pctPertumbuhan(now, prev) : null;
  const hint = lastMonth ? `${bulanLabel(lastMonth)} ${tahun}` : 'belum ada data';

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Capaian Box Tim" value={now?.capaianBox === null || !now ? '-' : formatNumber(now.capaianBox)} hint={hint} icon={Package} />
        <Kpi label="Target Box Tim" value={now ? formatNumber(now.targetBox) : '-'} hint={capaian === null ? hint : `capaian ${formatPercent(capaian, 1)}`} icon={Target} tone="purple" />
        <Kpi label="Pertumbuhan" value={growth === null ? '-' : `${growth > 0 ? '+' : ''}${formatPercent(growth, 1)}`} hint="capaian box vs bulan sebelumnya" icon={TrendingUp} tone="emerald" />
        <Kpi label="CS Tercatat" value={now ? formatNumber(now.cs) : '-'} hint={hint} icon={Users} tone="amber" />
      </div>
      <PertumbuhanManager tahun={tahun} records={records} />
    </>
  );
}
