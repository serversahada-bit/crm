import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { SearchParams } from '@/lib/params';
import { listRange, listSuggestions } from '@/lib/blasting';
import { getScope, ownRows } from '@/lib/scope';
import { rangeQuery } from '@/lib/range';
import { LoadingBlock, PageHeader } from '@/components/ui';
import { BlastingManager } from '@/components/BlastingForms';
import { BLAST_DESCRIPTION, BlastTabs, readBlastRange, todayWib } from './shared';

export default function BlastingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Jadwal Blasting" description={BLAST_DESCRIPTION} />
      <Suspense fallback={<LoadingBlock label="Memuat jadwal blasting..." />}>
        <IsiBlast searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function IsiBlast({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const range = readBlastRange(sp);
  const today = todayWib();
  const [all, allSuggestions, scope] = await Promise.all([listRange(range.dari, range.sampai), listSuggestions(), getScope()]);
  const records = ownRows(all, scope, (r) => r.cs); // CS: hanya jadwal blasting miliknya
  const suggestions = scope.all ? allSuggestions : { ...allSuggestions, cs: [scope.name.toUpperCase()] };
  // Tanggal baris baru: hari ini bila masuk rentang, selain itu awal rentang.
  const defaultTanggal = today >= range.dari && today <= range.sampai ? today : range.dari;
  return (
    <>
      <BlastTabs active="/blasting" sp={sp} range={range} />
      <BlastingManager
        key={rangeQuery(range)}
        view="input"
        month={defaultTanggal.slice(0, 7)}
        records={records}
        suggestions={suggestions}
        defaultTanggal={defaultTanggal}
        exportQuery={rangeQuery(range)}
      />
    </>
  );
}
