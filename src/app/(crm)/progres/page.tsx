import { Suspense } from 'react';
import { MapPin, Package, Repeat, Target } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth, listNames } from '@/lib/progres';
import { conversionRate, sumProgres, upSell } from '@/lib/progresForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { ProgresManager } from '@/components/ProgresForms';
import { formatNumber, formatPercent } from '@/utils/formatters';

export default function ProgresPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Progres CS Harian"
        description="Input harian leads, alamat (closing), dan box per CS per produk. CR (alamat ÷ leads) dan up sell (box ÷ alamat) dihitung otomatis."
      />
      <Suspense fallback={<LoadingBlock label="Memuat progres CS..." />}>
        <Progres searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function Progres({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const [records, names] = await Promise.all([listMonth(month), listNames()]);
  const total = sumProgres(records.map((r) => r.values));
  // CR hanya dari baris yang mencatat leads (tim CRM umumnya tidak mencatat leads).
  const withLeads = sumProgres(records.filter((r) => r.values.leads > 0).map((r) => r.values));
  const cr = conversionRate(withLeads);
  const up = upSell(total);

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Leads" value={formatNumber(total.leads)} hint={`${records.length} data progres bulan ini`} icon={Target} />
        <Kpi label="Alamat (Closing)" value={formatNumber(total.alamat)} icon={MapPin} tone="emerald" />
        <Kpi label="Box" value={formatNumber(total.box)} hint={up === null ? undefined : `Up sell ${formatNumber(up, 2)} box / alamat`} icon={Package} tone="purple" />
        <Kpi label="CR" value={cr === null ? '-' : formatPercent(cr, 2)} hint="Alamat ÷ leads (data yang ada leads-nya)" icon={Repeat} tone="amber" />
      </div>
      <ProgresManager month={month} records={records} names={names} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
