import { Suspense } from 'react';
import { CheckCheck, Database, Megaphone, Percent } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth, listRange, listSuggestions } from '@/lib/blasting';
import { BlastHistory } from '@/components/BlastHistory';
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

  // Riwayat per data memakai 90 hari terakhir, tidak terikat bulan yang dipilih.
  const HISTORY_DAYS = 90;
  const historyFrom = new Date(Date.parse(today) - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);
  const [records, suggestions, history] = await Promise.all([listMonth(month), listSuggestions(), listRange(historyFrom, today)]);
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
      <BlastHistory records={history} today={today} sp={sp} days={HISTORY_DAYS} />
      <BlastingManager month={month} records={records} suggestions={suggestions} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
