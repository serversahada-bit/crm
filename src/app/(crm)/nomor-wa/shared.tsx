import { Suspense } from 'react';
import { Ban, CheckCircle2, Moon, PenLine, Smartphone, TriangleAlert } from 'lucide-react';
import { PageTabs } from '@/components/PageTabs';
import { requireUser } from '@/lib/auth';
import { SearchParams } from '@/lib/params';
import { listLatest, listRange } from '@/lib/nomorWa';
import { getScope, ownRows } from '@/lib/scope';
import { rangeQuery, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { countStatus } from '@/lib/nomorWaForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { NomorWaManager } from '@/components/NomorWaForms';
import { formatDate, formatNumber } from '@/utils/formatters';

export const NOMOR_TABS = [
  { href: '/nomor-wa', label: 'Status Harian', icon: PenLine },
  { href: '/nomor-wa/ringkasan', label: 'Status per Nomor', icon: Smartphone },
] as const;

/** Halaman Update Nomor CRM; `view` = sub menu (tabel isian harian atau ringkasan per nomor). */
export function NomorWaPage({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  return (
    <>
      <PageHeader
        title="Update Nomor CRM"
        description="Status harian nomor WA CRM (Aktif, Dibatasi, Terblokir, Resting) beserta metode, jenis data, dan produknya."
      />
      <Suspense fallback={<LoadingBlock label="Memuat status nomor..." />}>
        <NomorWa searchParams={searchParams} view={view} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function NomorWa({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const range = readRange(sp, thisMonth(today));
  const month = range.sampai.slice(0, 7);

  const [allRecords, allLatest, scope] = await Promise.all([listRange(range.dari, range.sampai), listLatest(), getScope()]);
  // CS hanya melihat nomor WA yang dia pegang.
  const records = ownRows(allRecords, scope, (r) => r.cs);
  const latest = ownRows(allLatest, scope, (r) => r.cs);
  // Kartu ringkasan = status pada tanggal terakhir yang terisi di bulan ini.
  const lastDate = records.length ? records[records.length - 1].tanggal : null;
  const lastDay = countStatus(records.filter((r) => r.tanggal === lastDate));
  const hint = lastDate ? `per ${formatDate(lastDate)}` : 'belum ada data di rentang ini';

  return (
    <>
      <PageTabs tabs={NOMOR_TABS} active={view === 'rekap' ? '/nomor-wa/ringkasan' : '/nomor-wa'} query={rangeQuery(range)} />
      <RangeFilter path={view === 'rekap' ? '/nomor-wa/ringkasan' : '/nomor-wa'} sp={sp} range={range} today={today} />
      {view === 'rekap' && (
      <div className="stats-grid">
        <Kpi label="Nomor Aktif" value={formatNumber(lastDay.Aktif)} hint={hint} icon={CheckCircle2} tone="emerald" />
        <Kpi label="Dibatasi" value={formatNumber(lastDay.Dibatasi)} hint={hint} icon={TriangleAlert} tone="amber" />
        <Kpi label="Terblokir" value={formatNumber(lastDay.Terblokir)} hint={hint} icon={Ban} tone="purple" />
        <Kpi label="Resting" value={formatNumber(lastDay.Resting)} hint={hint} icon={Moon} />
      </div>
      )}
      <NomorWaManager key={rangeQuery(range)} view={view} exportQuery={rangeQuery(range)} month={month} records={records} latest={latest} defaultTanggal={today >= range.dari && today <= range.sampai ? today : range.dari} />
    </>
  );
}
