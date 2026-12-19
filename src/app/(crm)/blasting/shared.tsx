import { History, PenLine, Users } from 'lucide-react';
import type { SearchParams } from '@/lib/params';
import { DateRange, rangeQuery, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { PageTabs } from '@/components/PageTabs';

export const BLAST_TABS = [
  { href: '/blasting', label: 'Isi Blast', icon: PenLine },
  { href: '/blasting/rekap', label: 'Rekap per CS', icon: Users },
  { href: '/blasting/riwayat', label: 'Riwayat per Data', icon: History },
] as const;

export const BLAST_DESCRIPTION =
  'Catatan blasting WA per CS: tipe, produk, data yang di-blast, jam, jumlah data, dan data ter-blast. Persentase terkirim dihitung otomatis.';

/** Tanggal hari ini di WIB, "YYYY-MM-DD". */
export function todayWib(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

/** Rentang tanggal dari URL; default bulan berjalan. */
export function readBlastRange(sp: SearchParams): DateRange {
  return readRange(sp, thisMonth(todayWib()));
}

/** Tab sub menu + filter dari-sampai tanggal (rentang ikut terbawa saat pindah tab). */
export function BlastTabs({ active, sp, range }: { active: string; sp: SearchParams; range: DateRange }) {
  return (
    <>
      <PageTabs tabs={BLAST_TABS} active={active} query={rangeQuery(range)} />
      <RangeFilter path={active} sp={sp} range={range} today={todayWib()} />
    </>
  );
}
