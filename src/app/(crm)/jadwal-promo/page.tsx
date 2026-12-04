import { Suspense } from 'react';
import { CalendarRange, MapPin, Package, Repeat } from 'lucide-react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listMonth } from '@/lib/jadwalPromo';
import { promoUpsell, sumCapaian } from '@/lib/jadwalPromoForm';
import { Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { JadwalPromoManager } from '@/components/JadwalPromoForms';
import { PromoCalendar } from '@/components/PromoCalendar';
import { formatNumber } from '@/utils/formatters';

export default function JadwalPromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Jadwal Promo CRM"
        description="Kalender program promo per produk: jenis/hadiah promo, peruntukan data, bonus, capaian alamat & box, up sell, value creation, dan evaluasi."
      />
      <Suspense fallback={<LoadingBlock label="Memuat jadwal promo..." />}>
        <JadwalPromo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

async function JadwalPromo({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser(); // juga menandai halaman dihitung per request (tanggal hari ini)
  const sp = await searchParams;
  const today = todayWib();
  const bulanParam = param(sp, 'bulan');
  const month = /^\d{4}-\d{2}$/.test(bulanParam) ? bulanParam : today.slice(0, 7);

  const records = await listMonth(month);
  const total = sumCapaian(records);
  const up = promoUpsell(total);
  const dated = records.filter((r) => r.tanggal);
  const upcoming = dated.filter((r) => r.tanggal >= today).length;

  return (
    <>
      <div className="stats-grid">
        <Kpi label="Promo Bulan Ini" value={formatNumber(new Set(records.map((r) => `${r.tanggal}|${r.promo}`)).size)} hint={`${records.length} baris (per produk), ${upcoming} belum jalan`} icon={CalendarRange} />
        <Kpi label="Capaian Alamat" value={formatNumber(total.alamat)} icon={MapPin} tone="emerald" />
        <Kpi label="Capaian Box" value={formatNumber(total.box)} icon={Package} tone="purple" />
        <Kpi label="Up Sell" value={up === null ? '-' : formatNumber(up, 2)} hint="Box ÷ alamat" icon={Repeat} tone="amber" />
      </div>
      <PromoCalendar month={month} records={records} today={today} />
      <JadwalPromoManager month={month} records={records} defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
    </>
  );
}
