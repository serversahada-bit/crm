import { Suspense } from 'react';
import { CheckCheck, Database, Megaphone, Percent } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth, listSuggestions } from '@/lib/blasting';
import { deliveryRate, sumBlast } from '@/lib/blastingForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { BlastingManager } from '@/components/BlastingForms';
import { formatNumber, formatPercent } from '@/utils/formatters';

export default function BlastingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Jadwal Blasting"
        description="Catatan blasting WA per CS: tipe, produk, data yang di-blast, jam, jumlah data, dan data ter-blast. Persentase terkirim dihitung otomatis."
      />
      <Suspense fallback={<LoadingBlock label="Memuat jadwal blasting..." />}>
        <Blasting searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function Blasting({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const [records, suggestions] = await Promise.all([listMonth(month), listSuggestions()]);
  const total = sumBlast(records);
  const rate = deliveryRate(total);
  const csCount = new Set(records.map((r) => r.cs)).size;

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Kegiatan Blast" value={formatNumber(total.blast)} hint={`${csCount} CS bulan ini`} icon={Megaphone} />
        <Kpi label="Jumlah Data" value={formatNumber(total.jumlah)} icon={Database} tone="purple" />
        <Kpi label="Data Ter-Blast" value={formatNumber(total.terblast)} icon={CheckCheck} tone="emerald" />
        <Kpi label="% Terkirim" value={rate === null ? '-' : formatPercent(rate, 1)} hint="Ter-blast ÷ jumlah data" icon={Percent} tone="amber" />
      </div>
      <BlastingManager month={month} records={records} suggestions={suggestions} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
