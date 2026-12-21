import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { SearchParams } from '@/lib/params';
import { listRange } from '@/lib/blasting';
import { getScope, ownRows } from '@/lib/scope';
import { BlastHistory } from '@/components/BlastHistory';
import { LoadingBlock, PageHeader } from '@/components/ui';
import { addDays, readRange } from '@/lib/range';
import { BLAST_DESCRIPTION, BlastTabs, todayWib } from '../shared';

/** Riwayat per data: default 90 hari terakhir, bisa diganti lewat filter dari-sampai. */
const HISTORY_DAYS = 90;

export default function RiwayatBlastingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Jadwal Blasting" description={BLAST_DESCRIPTION} />
      <Suspense fallback={<LoadingBlock label="Memuat riwayat blast..." />}>
        <Riwayat searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Riwayat({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const sp = await searchParams;
  const today = todayWib();
  const range = readRange(sp, { dari: addDays(today, -(HISTORY_DAYS - 1)), sampai: today });
  const history = ownRows(await listRange(range.dari, range.sampai), await getScope(), (r) => r.cs);
  const days = Math.round((Date.parse(range.sampai) - Date.parse(range.dari)) / 86_400_000) + 1;
  return (
    <>
      <BlastTabs active="/blasting/riwayat" sp={sp} range={range} />
      <BlastHistory records={history} today={range.sampai < today ? range.sampai : today} sp={sp} days={days} />
    </>
  );
}
