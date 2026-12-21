import { Suspense } from 'react';
import { getScope, ownRows } from '@/lib/scope';
import Form from 'next/form';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { CheckCheck, ClipboardCheck, MessageCircle, MessagesSquare, PenLine, Users } from 'lucide-react';
import { PageTabs } from '@/components/PageTabs';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listRange, listSuggestions } from '@/lib/respon';
import { rangeQuery, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { sumRespon } from '@/lib/responForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { ResponManager } from '@/components/ResponForms';
import { formatNumber, formatPercent } from '@/utils/formatters';
import { isAdminRole } from '@/lib/roles';

export const RESPON_TABS = [
  { href: '/respon', label: 'Isi Respon', icon: PenLine },
  { href: '/respon/rekap', label: 'Rekap per CS', icon: Users },
] as const;

/** Halaman Monitoring Respon; `view` = sub menu (tabel isian atau rekap). */
export function ResponPage({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  return (
    <>
      <PageHeader
        title="Monitoring Respon"
        description="Catatan respon customer per CS: kategori chat, kendala, tagih hasil, dan hasil akhirnya. Rekomendasi aksi diisi oleh koor / SPV."
      />
      <Suspense fallback={<LoadingBlock label="Memuat monitoring respon..." />}>
        <Respon searchParams={searchParams} view={view} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function Respon({ searchParams, view }: { searchParams: Promise<SearchParams>; view: 'input' | 'rekap' }) {
  const me = await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const range = readRange(sp, thisMonth(today));
  const month = range.sampai.slice(0, 7);

  const [allRows, allSuggestions, scope] = await Promise.all([listRange(range.dari, range.sampai), listSuggestions(), getScope()]);
  // CS hanya melihat respon miliknya (filter CS disembunyikan); admin bisa memilih CS.
  const all = ownRows(allRows, scope, (r) => r.cs);
  const suggestions = scope.all ? allSuggestions : { ...allSuggestions, cs: [scope.name.toUpperCase()] };
  // Filter per CS untuk seluruh halaman (angka ringkasan ikut). Akun CS otomatis melihat datanya sendiri.
  const csNames = [...new Set([...all.map((r) => r.cs), ...suggestions.cs])].sort();
  const myCs = csNames.find((n) => n.toUpperCase() === (me.namaCs ?? '').toUpperCase()) ?? '';
  const csParam = scope.all ? param(sp, 'cs', isAdminRole(me.role) ? '' : myCs) : '';
  const csFilter = csParam === 'semua' ? '' : csParam;
  const records = csFilter ? all.filter((r) => r.cs === csFilter) : all;
  const total = sumRespon(records);
  const share = (n: number) => (total.respon ? `${formatPercent(n / total.respon, 1)} dari respon` : undefined);
  const csCount = new Set(records.map((r) => r.cs)).size;

  return (
    <>
      <PageTabs tabs={RESPON_TABS} active={view === 'rekap' ? '/respon/rekap' : '/respon'} query={`${rangeQuery(range)}${csFilter ? `&cs=${encodeURIComponent(csFilter)}` : ''}`} />
      <RangeFilter path={view === 'rekap' ? '/respon/rekap' : '/respon'} sp={sp} range={range} today={today}>
        {scope.all && <Form action="" className="filter-bar">
          <input type="hidden" name="dari" value={range.dari} />
          <input type="hidden" name="sampai" value={range.sampai} />
          <label className="field">
            <span>CS</span>
            <AutoSubmitSelect name="cs" defaultValue={csFilter || 'semua'}>
              <option value="semua">Semua CS</option>
              {csNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
        </Form>}
      </RangeFilter>
      {view === 'rekap' && (
      <div className="stats-grid">
        <Kpi label="Respon Customer" value={formatNumber(total.respon)} hint={csFilter ? `${csFilter} · rentang ini` : `${csCount} CS di rentang ini`} icon={MessageCircle} />
        <Kpi
          label="Discussion + Negotiation"
          value={formatNumber(total.perKategori.Discussion + total.perKategori.Negotiation)}
          hint={share(total.perKategori.Discussion + total.perKategori.Negotiation)}
          icon={MessagesSquare}
          tone="purple"
        />
        <Kpi label="Sudah Ditagih" value={formatNumber(total.ditagih)} hint={share(total.ditagih)} icon={ClipboardCheck} tone="amber" />
        <Kpi label="Ada Hasil" value={formatNumber(total.adaHasil)} hint={share(total.adaHasil)} icon={CheckCheck} tone="emerald" />
      </div>
      )}
      <ResponManager key={`${csFilter}|${rangeQuery(range)}`} view={view} exportQuery={rangeQuery(range)} canSetAksi={isAdminRole(me.role)} month={month} records={records} suggestions={suggestions} defaultTanggal={today >= range.dari && today <= range.sampai ? today : range.dari} />
    </>
  );
}
