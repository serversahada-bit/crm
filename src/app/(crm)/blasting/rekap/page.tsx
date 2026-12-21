import { Suspense } from 'react';
import { CheckCheck, Database, Megaphone, Percent } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { SearchParams } from '@/lib/params';
import { listRange } from '@/lib/blasting';
import { getScope, ownRows } from '@/lib/scope';
import { rangeQuery } from '@/lib/range';
import { deliveryRate, sumBlast } from '@/lib/blastingForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { BlastingManager } from '@/components/BlastingForms';
import { formatNumber, formatPercent } from '@/utils/formatters';
import { BLAST_DESCRIPTION, BlastTabs, readBlastRange } from '../shared';

export default function RekapBlastingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Jadwal Blasting" description={BLAST_DESCRIPTION} />
      <Suspense fallback={<LoadingBlock label="Memuat rekap blasting..." />}>
        <Rekap searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Rekap({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const sp = await searchParams;
  const range = readBlastRange(sp);
  const records = ownRows(await listRange(range.dari, range.sampai), await getScope(), (r) => r.cs);
  const total = sumBlast(records);
  const rate = deliveryRate(total);
  const csCount = new Set(records.map((r) => r.cs)).size;
  return (
    <>
      <BlastTabs active="/blasting/rekap" sp={sp} range={range} />
      <div className="stats-grid">
        <Kpi label="Kegiatan Blast" value={formatNumber(total.blast)} hint={`${csCount} CS di rentang ini`} icon={Megaphone} />
        <Kpi label="Jumlah Data" value={formatNumber(total.jumlah)} icon={Database} tone="purple" />
        <Kpi label="Data Ter-Blast" value={formatNumber(total.terblast)} icon={CheckCheck} tone="emerald" />
        <Kpi label="% Terkirim" value={rate === null ? '-' : formatPercent(rate, 1)} hint="Ter-blast ÷ jumlah data" icon={Percent} tone="amber" />
      </div>
      <BlastingManager
        key={rangeQuery(range)}
        view="rekap"
        month={range.sampai.slice(0, 7)}
        records={records}
        suggestions={{ cs: [], nomorWa: [] }}
        defaultTanggal={range.dari}
        exportQuery={rangeQuery(range)}
      />
    </>
  );
}
