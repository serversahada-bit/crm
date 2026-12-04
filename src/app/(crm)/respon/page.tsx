import { Suspense } from 'react';
import Form from 'next/form';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { CheckCheck, ClipboardCheck, MessageCircle, MessagesSquare } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth, listSuggestions } from '@/lib/respon';
import { sumRespon } from '@/lib/responForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { ResponManager } from '@/components/ResponForms';
import { formatNumber, formatPercent } from '@/utils/formatters';

export default function ResponPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Monitoring Respon"
        description="Catatan respon customer per CS: kategori chat, kendala, tagih hasil, dan hasil akhirnya. Rekomendasi aksi diisi oleh koor / SPV."
      />
      <Suspense fallback={<LoadingBlock label="Memuat monitoring respon..." />}>
        <Respon searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function Respon({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const me = await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const [all, suggestions] = await Promise.all([listMonth(month), listSuggestions()]);
  // Filter per CS untuk seluruh halaman (angka ringkasan ikut). Akun CS otomatis melihat datanya sendiri.
  const csNames = [...new Set([...all.map((r) => r.cs), ...suggestions.cs])].sort();
  const myCs = csNames.find((n) => n.toUpperCase() === (me.namaCs ?? '').toUpperCase()) ?? '';
  const csParam = param(sp, 'cs', me.role === 'admin' ? '' : myCs);
  const csFilter = csParam === 'semua' ? '' : csParam;
  const records = csFilter ? all.filter((r) => r.cs === csFilter) : all;
  const total = sumRespon(records);
  const share = (n: number) => (total.respon ? `${formatPercent(n / total.respon, 1)} dari respon` : undefined);
  const csCount = new Set(records.map((r) => r.cs)).size;

  return (
    <>
      <Form action="" className="filter-bar">
        <input type="hidden" name="bulan" value={month} />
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
      </Form>
      <div className="stats-grid">
        <Kpi label="Respon Customer" value={formatNumber(total.respon)} hint={csFilter ? `${csFilter} · bulan ini` : `${csCount} CS bulan ini`} icon={MessageCircle} />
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
      <ResponManager key={csFilter} canSetAksi={me.role === 'admin'} month={month} records={records} suggestions={suggestions} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
