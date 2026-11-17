import { Suspense } from 'react';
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
        description="Catatan respon customer per CS: kategori chat, kendala, rekomendasi aksi, tagih hasil, dan hasil akhirnya."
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
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const [records, suggestions] = await Promise.all([listMonth(month), listSuggestions()]);
  const total = sumRespon(records);
  const share = (n: number) => (total.respon ? `${formatPercent(n / total.respon, 1)} dari respon` : undefined);
  const csCount = new Set(records.map((r) => r.cs)).size;

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Respon Customer" value={formatNumber(total.respon)} hint={`${csCount} CS bulan ini`} icon={MessageCircle} />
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
      <ResponManager month={month} records={records} suggestions={suggestions} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
