import { Suspense } from 'react';
import { Coins, Percent, Send, Wallet } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth } from '@/lib/performaBlast';
import { blastCpa, blastCr, blastUpsell, sumBlastValues, totalSpend } from '@/lib/performaBlastForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { PerformaBlastManager } from '@/components/PerformaBlastForms';
import { formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export default function PerformaBlastPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Performa Blast CRM"
        description="Biaya blast harian (cost chat, ongkir, promo, free produk) dibanding hasilnya (data, closing, box, omset). CR, up sell, dan CPA dihitung otomatis."
      />
      <Suspense fallback={<LoadingBlock label="Memuat performa blast..." />}>
        <PerformaBlast searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function PerformaBlast({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const records = await listMonth(month);
  const t = sumBlastValues(records.map((r) => r.values));
  const cr = blastCr(t);
  const up = blastUpsell(t);
  const cpa = blastCpa(t);

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Total Spend" value={formatRupiah(totalSpend(t))} hint={`${new Set(records.map((r) => r.tanggal)).size} hari tercatat`} icon={Wallet} />
        <Kpi label="Data Di-blast" value={formatNumber(t.data)} hint={`${formatNumber(t.closing)} closing${cr === null ? '' : ` (CR ${formatPercent(cr, 2)})`}`} icon={Send} tone="purple" />
        <Kpi label="Omset" value={formatRupiah(t.omset)} hint={`${formatNumber(t.box)} box${up === null ? '' : `, up sell ${formatNumber(up, 2)}`}`} icon={Coins} tone="emerald" />
        <Kpi label="CPA" value={cpa === null ? '-' : formatPercent(cpa, 2)} hint="Total spend ÷ omset" icon={Percent} tone="amber" />
      </div>
      <PerformaBlastManager month={month} records={records} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
