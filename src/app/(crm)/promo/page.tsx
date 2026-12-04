import { Suspense } from 'react';
import { connection } from 'next/server';
import Form from 'next/form';
import { Download, Gift, ShoppingBag, Truck, Wallet } from 'lucide-react';
import { getDataset } from '@/lib/dataset';
import { monthParam, promoReport, REPORT_PRODUCTS, reportProductLabel } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { AutoSubmitInput, AutoSubmitSelect } from '@/components/ShellControls';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export default function PromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Omset & Promo Harian"
        description="Otomatis dari data transaksi order CRM (tanpa input): omset, closing, box, diskon ongkir, free produk, dan hadiah per hari. Order batal, retur, dan marketplace tidak dihitung."
      />
      <Suspense fallback={<LoadingBlock label="Menghitung omset & promo..." />}>
        <Promo searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const pct = (part: number, whole: number) => (whole > 0 ? formatPercent(part / whole, 1) : '-');
const dash = (n: number, fmt = formatNumber) => (n ? fmt(n) : <span className="muted-small">-</span>);

async function Promo({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini
  const sp = await searchParams;
  const month = monthParam(param(sp, 'bulan'));
  const produk = REPORT_PRODUCTS.some((p) => p.code === param(sp, 'produk')) ? param(sp, 'produk') : '';
  const r = await promoReport(await getDataset(), month, produk);
  const t = r.total;
  const hasSp = r.totalSalesPromotion > 0;

  return (
    <>
      <Form action="" className="filter-bar">
        <label className="field">
          <span>Bulan</span>
          <AutoSubmitInput type="month" name="bulan" defaultValue={month} />
        </label>
        <label className="field">
          <span>Produk</span>
          <AutoSubmitSelect name="produk" defaultValue={produk}>
            <option value="">Semua produk</option>
            {REPORT_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <a className="btn-ghost filter-action" href={`/api/export/promo?bulan=${month}${produk ? `&produk=${produk}` : ''}`}>
          <Download size={15} /> Export Excel
        </a>
      </Form>

      <div className="stats-grid">
        <Kpi label="Omset CRM" value={formatCompactRupiah(t.omset)} hint={`${formatNumber(t.closing)} closing · ${formatNumber(t.qty)} box`} icon={Wallet} />
        <Kpi label="Diskon Ongkir" value={formatCompactRupiah(t.diskon)} hint={`${pct(t.diskon, t.omset)} dari omset`} icon={Truck} tone="amber" />
        <Kpi label="Free Produk" value={`${formatNumber(t.freeProduk)} pcs`} hint="Produk gratis (kolom hadiah)" icon={ShoppingBag} tone="emerald" />
        <Kpi label="Hadiah" value={`${formatNumber(t.hadiah)} pcs`} hint="Toples, gelas, totebag, mug, dll." icon={Gift} tone="purple" />
      </div>

      {!produk && (
        <Card title="Rekap per Produk" description="Sales promotion dari file Progres yang sudah diimpor, sebagai pembanding (termasuk nilai hadiah & free produk).">
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th className="num">Closing</th>
                  <th className="num">Box</th>
                  <th className="num">Omset</th>
                  <th className="num">Diskon ongkir</th>
                  <th className="num">% omset</th>
                  <th className="num">Free produk</th>
                  <th className="num">Hadiah</th>
                  <th className="num">Sales promo (Progres)</th>
                </tr>
              </thead>
              <tbody>
                {r.perProduct.map((p) => (
                  <tr key={p.code}>
                    <td>
                      <strong>{reportProductLabel(p.code)}</strong>
                    </td>
                    <td className="num">{formatNumber(p.t.closing)}</td>
                    <td className="num">{formatNumber(p.t.qty)}</td>
                    <td className="num nowrap">{formatRupiah(p.t.omset)}</td>
                    <td className="num nowrap">{formatRupiah(p.t.diskon)}</td>
                    <td className="num">{pct(p.t.diskon, p.t.omset)}</td>
                    <td className="num">{dash(p.t.freeProduk)}</td>
                    <td className="num">{dash(p.t.hadiah)}</td>
                    <td className="num nowrap">{dash(p.salesPromotion, formatRupiah)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Per hari · {produk ? reportProductLabel(produk) : 'semua produk'}</strong> · terbaru di atas
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="num">Closing</th>
                <th className="num">Box</th>
                <th className="num">Omset</th>
                <th className="num">Diskon ongkir</th>
                <th className="num">% omset</th>
                <th className="num">Free produk</th>
                <th className="num">Hadiah</th>
                {hasSp && <th className="num">Sales promo (Progres)</th>}
              </tr>
            </thead>
            <tbody>
              {r.days.map((d) => (
                <tr key={d.date} className={d.t.orders ? undefined : 'row-muted'}>
                  <td className="nowrap">{formatDate(d.date)}</td>
                  <td className="num">{dash(d.t.closing)}</td>
                  <td className="num">{dash(d.t.qty)}</td>
                  <td className="num nowrap">{dash(d.t.omset, formatRupiah)}</td>
                  <td className="num nowrap">{dash(d.t.diskon, formatRupiah)}</td>
                  <td className="num">{d.t.omset ? pct(d.t.diskon, d.t.omset) : ''}</td>
                  <td className="num">{dash(d.t.freeProduk)}</td>
                  <td className="num">{dash(d.t.hadiah)}</td>
                  {hasSp && <td className="num nowrap">{dash(d.salesPromotion, formatRupiah)}</td>}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <td className="num">{formatNumber(t.closing)}</td>
                <td className="num">{formatNumber(t.qty)}</td>
                <td className="num nowrap">{formatRupiah(t.omset)}</td>
                <td className="num nowrap">{formatRupiah(t.diskon)}</td>
                <td className="num">{pct(t.diskon, t.omset)}</td>
                <td className="num">{formatNumber(t.freeProduk)}</td>
                <td className="num">{formatNumber(t.hadiah)}</td>
                {hasSp && <td className="num nowrap">{formatRupiah(r.totalSalesPromotion)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p className="muted-small">
        Diskon ongkir = kolom <code>diskon</code> di data transaksi (ongkir + fee COD yang ditanggung). Free produk & hadiah dihitung dari kolom{' '}
        <code>hadiah</code> (mis. &quot;1_Gamamilk Plus Eco; 1_Toples CRM&quot;) dalam pcs. Closing = no. HP unik per hari.
      </p>
    </>
  );
}
