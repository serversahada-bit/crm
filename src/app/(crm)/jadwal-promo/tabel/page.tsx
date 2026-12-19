import { Suspense } from 'react';
import { requireUser } from '@/lib/auth';
import { param, SearchParams } from '@/lib/params';
import { listRangeDates } from '@/lib/jadwalPromo';
import { rangeQuery } from '@/lib/range';
import { isJpProduct } from '@/lib/jadwalPromoForm';
import { LoadingBlock, PageHeader } from '@/components/ui';
import { JadwalPromoManager } from '@/components/JadwalPromoForms';
import { PROMO_DESCRIPTION, PromoRangeNav, readPromoRange, todayWib } from '../subnav';

export default function TabelJadwalPromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Jadwal Promo CRM" description={PROMO_DESCRIPTION} />
      <Suspense fallback={<LoadingBlock label="Memuat jadwal promo..." />}>
        <Tabel searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Tabel({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const sp = await searchParams;
  const range = readPromoRange(sp);
  const today = todayWib();
  // Bulan untuk isian baru (tanggal "5" / All day): bulan hari ini bila masuk rentang, selain itu bulan awal rentang.
  const month = (today >= range.dari && today <= range.sampai ? today : range.dari).slice(0, 7);
  const produk = param(sp, 'produk');
  const records = await listRangeDates(range.dari, range.sampai);
  return (
    <>
      <PromoRangeNav active="/jadwal-promo/tabel" sp={sp} range={range} />
      <JadwalPromoManager
        key={rangeQuery(range)}
        month={month}
        records={records}
        initialProduk={isJpProduct(produk) ? produk : 'all'}
        today={today}
        exportQuery={rangeQuery(range)}
      />
    </>
  );
}
