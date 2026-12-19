import { Suspense } from 'react';
import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { SearchParams } from '@/lib/params';
import { listRangeDates } from '@/lib/jadwalPromo';
import { rangeQuery } from '@/lib/range';
import { JP_PRODUCTS, promoUpsell, sumCapaian } from '@/lib/jadwalPromoForm';
import { LoadingBlock, PageHeader } from '@/components/ui';
import { formatNumber } from '@/utils/formatters';
import { PROMO_DESCRIPTION, PromoRangeNav, readPromoRange } from '../subnav';

export default function RekapJadwalPromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader title="Jadwal Promo CRM" description={PROMO_DESCRIPTION} />
      <Suspense fallback={<LoadingBlock label="Memuat rekap promo..." />}>
        <Rekap searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const cell = (n: number) => (n ? formatNumber(n) : <span className="muted-small">-</span>);
const upText = (v: { alamat: number; box: number }) => {
  const up = promoUpsell(v);
  return up === null ? '' : formatNumber(up, 2);
};

async function Rekap({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const sp = await searchParams;
  const range = readPromoRange(sp);
  const q = rangeQuery(range);
  const records = await listRangeDates(range.dari, range.sampai);
  const rekap = JP_PRODUCTS.map((p) => {
    const list = records.filter((r) => r.produk === p.code);
    return { ...p, count: list.length, ...sumCapaian(list) };
  }).filter((p) => p.count);
  const total = sumCapaian(rekap);

  return (
    <>
      <PromoRangeNav active="/jadwal-promo/rekap" sp={sp} range={range} />
      {rekap.length === 0 ? (
        <section className="table-card">
          <div className="empty">
            Belum ada jadwal promo di rentang ini.{' '}
            <Link className="link" href={`/jadwal-promo/tabel?${q}`}>
              Isi di Tabel Jadwal →
            </Link>
          </div>
        </section>
      ) : (
        <>
          <p className="muted-small rekap-hint">Klik kartu produk untuk membuka promonya di Tabel Jadwal.</p>
          <div className="rekap-grid">
            {[...rekap.map((p) => ({ ...p, href: `/jadwal-promo/tabel?${q}&produk=${p.code}`, total: false })),
              { code: 'TOTAL', label: 'Total semua produk', count: records.length, ...total, href: `/jadwal-promo/tabel?${q}`, total: true }].map((p) => (
              <Link key={p.code} href={p.href} className={`rekap-card${p.total ? ' is-total' : ''}`}>
                <span className="rekap-name">{p.label}</span>
                <span className="rekap-count">
                  <strong>{formatNumber(p.count)}</strong> promo
                </span>
                <dl className="rekap-stats">
                  <div>
                    <dt>Alamat</dt>
                    <dd>{cell(p.alamat)}</dd>
                  </div>
                  <div>
                    <dt>Box</dt>
                    <dd>{cell(p.box)}</dd>
                  </div>
                  <div>
                    <dt>Up sell</dt>
                    <dd>{upText(p) || <span className="muted-small">-</span>}</dd>
                  </div>
                </dl>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
