import { Suspense } from 'react';
import { Coins, Gift, Truck, Users } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { listMonth } from '@/lib/biayaCrm';
import { biayaTotal, BIAYA_FIELDS, emptyBiaya, ONGKIR_SHARE, ongkirShare } from '@/lib/biayaCrmForm';
import { param, SearchParams } from '@/lib/params';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { BiayaManager } from '@/components/BiayaCrmForms';
import { formatPercent, formatRupiah } from '@/utils/formatters';

export default function BiayaCrmPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Biaya CRM Harian"
        description={`Catatan biaya CRM/CSO, free produk, dan ongkir Gamamilk per hari. Kolom ${formatPercent(ONGKIR_SHARE, 0)} ongkir dan total dihitung otomatis.`}
      />
      <Suspense fallback={<LoadingBlock label="Memuat data biaya..." />}>
        <BiayaCrm searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function BiayaCrm({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const records = await listMonth(month);
  const total = emptyBiaya();
  for (const r of records) for (const f of BIAYA_FIELDS) total[f.key] += r.values[f.key];
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01`));

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Total Biaya" value={formatRupiah(biayaTotal(total))} hint={`${records.length} biaya di ${monthLabel}`} icon={Coins} />
        <Kpi label="CRM/CSO" value={formatRupiah(total.biaya_crm)} icon={Users} tone="purple" />
        <Kpi label="Free Produk" value={formatRupiah(total.free_produk)} icon={Gift} tone="emerald" />
        <Kpi
          label="Ongkir"
          value={formatRupiah(total.ongkir)}
          hint={`${formatPercent(ONGKIR_SHARE, 0)}: ${formatRupiah(ongkirShare(total))}`}
          icon={Truck}
          tone="amber"
        />
      </div>
      <BiayaManager month={month} records={records} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
