import Form from 'next/form';
import { BarChart3, CalendarDays, Table2 } from 'lucide-react';
import { param, SearchParams } from '@/lib/params';
import { AutoSubmitInput } from '@/components/ShellControls';
import { RangeFilter } from '@/components/RangeFilter';
import { DateRange, rangeQuery, readRange, thisMonth } from '@/lib/range';
import { PageTabs } from '@/components/PageTabs';

/** Sub menu Jadwal Promo CRM (sama dengan sub menu di sidebar). */
export const PROMO_TABS = [
  { href: '/jadwal-promo', label: 'Kalender', icon: CalendarDays },
  { href: '/jadwal-promo/tabel', label: 'Tabel Jadwal', icon: Table2 },
  { href: '/jadwal-promo/rekap', label: 'Rekap Capaian', icon: BarChart3 },
] as const;

export const PROMO_DESCRIPTION =
  'Kalender program promo per produk: jenis/hadiah promo, peruntukan data, bonus, capaian alamat & box, up sell, value creation, dan evaluasi.';

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
export function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

/** Bulan dari ?bulan=YYYY-MM, default bulan ini (WIB). */
export function readMonth(sp: SearchParams): string {
  const bulan = param(sp, 'bulan');
  return /^\d{4}-\d{2}$/.test(bulan) ? bulan : todayWib().slice(0, 7);
}

/** Tab sub menu + pilihan bulan (Kalender), ikut terbawa saat pindah tab. */
export function PromoSubNav({ active, month }: { active: (typeof PROMO_TABS)[number]['href']; month: string }) {
  return (
    <PageTabs tabs={PROMO_TABS} active={active} query={`bulan=${month}`}>
      <Form action={active} className="subnav-month">
        <label className="field">
          <span>Bulan</span>
          <AutoSubmitInput type="month" name="bulan" defaultValue={month} key={month} required />
        </label>
      </Form>
    </PageTabs>
  );
}

/** Rentang tanggal Tabel Jadwal / Rekap; default bulan berjalan (?bulan= lama tetap dikenali). */
export function readPromoRange(sp: SearchParams): DateRange {
  return readRange(sp, thisMonth(todayWib()));
}

/** Tab sub menu + filter dari-sampai tanggal (Tabel Jadwal & Rekap Capaian). */
export function PromoRangeNav({ active, sp, range }: { active: (typeof PROMO_TABS)[number]['href']; sp: SearchParams; range: DateRange }) {
  return (
    <>
      <PageTabs tabs={PROMO_TABS} active={active} query={rangeQuery(range)} />
      <RangeFilter path={active} sp={sp} range={range} today={todayWib()} />
    </>
  );
}
