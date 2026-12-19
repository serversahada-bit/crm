import { Suspense } from 'react';
import { CalendarRange, MapPin, Package, Repeat } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { SearchParams } from '@/lib/params';
import { listMonth } from '@/lib/jadwalPromo';
import { promoUpsell, sumCapaian } from '@/lib/jadwalPromoForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { PromoCalendar } from '@/components/PromoCalendar';
import { formatNumber } from '@/utils/formatters';
import { PROMO_DESCRIPTION, PromoSubNav, readMonth, todayWib } from './subnav';

export default function JadwalPromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Jadwal Promo CRM" description={PROMO_DESCRIPTION} />
      <Suspense fallback={<LoadingBlock label="Memuat jadwal promo..." />}>
        <Kalender searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Kalender({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const month = readMonth(await searchParams);
  const today = todayWib();

  const records = await listMonth(month);
  const total = sumCapaian(records);
  const up = promoUpsell(total);
  const upcoming = records.filter((r) => r.tanggal && r.tanggal >= today).length;

  return (
    <>
      <PromoSubNav active="/jadwal-promo" month={month} />
      <div className="stats-grid">
        <Kpi label="Promo Bulan Ini" value={formatNumber(new Set(records.map((r) => `${r.tanggal}|${r.promo}`)).size)} hint={`${records.length} baris (per produk), ${upcoming} belum jalan`} icon={CalendarRange} />
        <Kpi label="Capaian Alamat" value={formatNumber(total.alamat)} icon={MapPin} tone="emerald" />
        <Kpi label="Capaian Box" value={formatNumber(total.box)} icon={Package} tone="purple" />
        <Kpi label="Up Sell" value={up === null ? '-' : formatNumber(up, 2)} hint="Box ÷ alamat" icon={Repeat} tone="amber" />
      </div>
      <PromoCalendar month={month} records={records} today={today} />
    </>
  );
}
