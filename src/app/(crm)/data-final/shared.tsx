import { Suspense } from 'react';
import Form from 'next/form';
import Link from 'next/link';
import { CalendarDays, CalendarRange, CalendarSearch, ChevronLeft, ChevronRight, Package, Repeat, Users, Wallet } from 'lucide-react';
import { requireAdmin } from '@/lib/auth';
import { finalBlocks, FinalKind, finalReport, getFinalNote, growthText, monthPeriod, rangePeriod, weekPeriod } from '@/lib/dataFinal';
import { rangeQuery, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { getDataset } from '@/lib/dataset';
import { todayWib } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { DocPreview } from '@/components/DocPreview';
import { FinalNotes } from '@/components/FinalNotes';
import { PageTabs } from '@/components/PageTabs';
import { AutoSubmitInput } from '@/components/ShellControls';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatNumber, formatRupiah } from '@/utils/formatters';

const TABS = [
  { href: '/data-final', label: 'Mingguan', icon: CalendarDays },
  { href: '/data-final/bulanan', label: 'Bulanan', icon: CalendarRange },
  { href: '/data-final/rentang', label: 'Rentang Tanggal', icon: CalendarSearch },
] as const;
const PATH: Record<FinalKind, string> = { mingguan: '/data-final', bulanan: '/data-final/bulanan', rentang: '/data-final/rentang' };

const DAY_MS = 86_400_000;
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const shiftMonth = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

/** Menu Data Final: rekap mingguan / bulanan untuk CEO, pratinjau + download Word. */
export function DataFinalPage({ searchParams, kind }: { searchParams: Promise<SearchParams>; kind: FinalKind }) {
  return (
    <>
      <PageHeader
        title="Data Final"
        description="Rekap mingguan & bulanan Tim CRM untuk CEO, otomatis dari data order: omset, closing, box, capaian per CRM & produk, biaya promo, retur, blasting, dan kampanye. Tambahkan catatan lalu download sebagai file Word."
      />
      <Suspense fallback={<LoadingBlock label="Menyusun laporan..." />}>
        <DataFinal searchParams={searchParams} kind={kind} />
      </Suspense>
    </>
  );
}

async function DataFinal({ searchParams, kind }: { searchParams: Promise<SearchParams>; kind: FinalKind }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const today = todayWib();
  const tanggalParam = param(sp, 'tanggal');
  const bulanParam = param(sp, 'bulan');
  const tanggal = /^\d{4}-\d{2}-\d{2}$/.test(tanggalParam) ? tanggalParam : today;
  const bulan = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);
  const range = readRange(sp, thisMonth(today));
  const period = kind === 'mingguan' ? weekPeriod(tanggal, today) : kind === 'bulanan' ? monthPeriod(bulan, today) : rangePeriod(range.dari, range.sampai, today);

  const [report, note] = await Promise.all([getDataset().then((ds) => finalReport(ds, period)), getFinalNote(period.key)]);
  const query = kind === 'mingguan' ? `tanggal=${period.from}` : kind === 'bulanan' ? `bulan=${bulan}` : rangeQuery(range);
  const downloadHref = `/api/export/data-final?jenis=${kind}&${query}`;
  const hint = (now: number, prev: number) => `${growthText(now, prev)} vs ${period.prevLabel}`;
  const up = (c: { qty: number; closing: number }) => (c.closing ? formatNumber(c.qty / c.closing, 2) : '-');

  return (
    <>
      <PageTabs tabs={TABS} active={PATH[kind]} query={kind === 'mingguan' ? `tanggal=${tanggal}` : kind === 'bulanan' ? `bulan=${bulan}` : rangeQuery(range)}>
        {kind !== 'rentang' && (
        <Form action={kind === 'mingguan' ? '/data-final' : '/data-final/bulanan'} className="subnav-month">
          <label className="field">
            <span>{kind === 'mingguan' ? 'Minggu (pilih tanggal mana saja)' : 'Bulan'}</span>
            <div className="day-nav">
              <Link
                className="icon-link"
                href={kind === 'mingguan' ? `?tanggal=${shift(period.from, -7)}` : `?bulan=${shiftMonth(bulan, -1)}`}
                title="Periode sebelumnya"
                aria-label="Periode sebelumnya"
              >
                <ChevronLeft size={16} />
              </Link>
              {kind === 'mingguan' ? (
                <AutoSubmitInput type="date" name="tanggal" defaultValue={tanggal} key={tanggal} required />
              ) : (
                <AutoSubmitInput type="month" name="bulan" defaultValue={bulan} key={bulan} required />
              )}
              <Link
                className="icon-link"
                href={kind === 'mingguan' ? `?tanggal=${shift(period.from, 7)}` : `?bulan=${shiftMonth(bulan, 1)}`}
                title="Periode berikutnya"
                aria-label="Periode berikutnya"
              >
                <ChevronRight size={16} />
              </Link>
            </div>
          </label>
        </Form>
        )}
      </PageTabs>
      {kind === 'rentang' && <RangeFilter path="/data-final/rentang" sp={sp} range={range} today={today} />}

      <p className="final-period">
        <strong>{period.label}</strong>
        {period.partial && <span className="pill tone-warning">Periode masih berjalan</span>}
        <span className="muted-small">dibanding {period.prevLabel}</span>
      </p>

      <div className="stats-grid">
        <Kpi label="Omset CRM" value={formatRupiah(report.now.omset)} hint={hint(report.now.omset, report.prev.omset)} icon={Wallet} tone="emerald" />
        <Kpi label="Closing (alamat)" value={formatNumber(report.now.closing)} hint={hint(report.now.closing, report.prev.closing)} icon={Users} />
        <Kpi label="Box" value={formatNumber(report.now.qty)} hint={hint(report.now.qty, report.prev.qty)} icon={Package} tone="purple" />
        <Kpi label="Up Sell" value={up(report.now)} hint={`box ÷ alamat · lalu ${up(report.prev)}`} icon={Repeat} tone="amber" />
      </div>

      <FinalNotes
        key={period.key}
        noteKey={period.key}
        initial={note.text}
        savedInfo={note.by ? `${note.by}, ${note.at.slice(0, 16)}` : ''}
        downloadHref={downloadHref}
      />

      <section className="card">
        <div className="card-head">
          <div>
            <h3>Pratinjau isi Word</h3>
            <p>Isi file Word sama dengan pratinjau ini (ditambah judul dan catatan di atas). Disusun untuk {me.nama || me.username}.</p>
          </div>
        </div>
        <DocPreview blocks={finalBlocks(report)} />
      </section>
    </>
  );
}
