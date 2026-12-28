import { Suspense } from 'react';
import { currentOwnFilter } from '@/lib/scope';
import { rangeQuery, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { connection } from 'next/server';
import Form from 'next/form';
import { Download, Gift, Package, Truck, Wallet } from 'lucide-react';
import { getDataset } from '@/lib/dataset';
import { GiftRekap, todayWib, promoReport, REPORT_PRODUCTS, reportProductLabel } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export default function PromoPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Omset & Promo Harian"
        description="Otomatis dari data transaksi order CRM (tanpa input): omset, closing, box, ongkir, biaya penanganan COD, voucher ongkir, cashback, free produk, dan hadiah per hari. Angka sama dengan sheet Sales (tab Soscom): tanggal order (Timestamp), produk = produk pertama order (product_name_1st), dan order retur tetap dihitung (ditampilkan juga di kolom Retur & Omset bersih). Order batal dan marketplace tidak dihitung."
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
  const range = readRange(sp, thisMonth(todayWib()));
  const produk = REPORT_PRODUCTS.some((p) => p.code === param(sp, 'produk')) ? param(sp, 'produk') : '';
  const r = await promoReport(await getDataset(), range, produk, await currentOwnFilter());
  const t = r.total;
  const hasSp = r.totalSalesPromotion > 0;
  const kirim = t.ongkir + t.fee; // ongkir + biaya penanganan COD

  return (
    <>
      <RangeFilter path="/promo" sp={sp} range={range} today={todayWib()}>
        <Form action="" className="filter-bar">
          <input type="hidden" name="dari" value={range.dari} />
          <input type="hidden" name="sampai" value={range.sampai} />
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
          <a className="btn-ghost filter-action" href={`/api/export/promo?${rangeQuery(range)}${produk ? `&produk=${produk}` : ''}`}>
            <Download size={15} /> Export Excel
          </a>
        </Form>
      </RangeFilter>

      <div className="stats-grid">
        <Kpi label="Omset CRM" value={formatCompactRupiah(t.omset)} hint={`${formatNumber(t.closing)} closing · ${formatNumber(t.qty)} box · retur ${formatNumber(t.retur)} order ${formatCompactRupiah(t.returOmset)} · bersih ${formatCompactRupiah(t.omset - t.returOmset)}`}
          icon={Wallet}
        />
        <Kpi
          label="Ongkir + Penanganan"
          value={formatCompactRupiah(kirim)}
          hint={`ongkir ${formatCompactRupiah(t.ongkir)} · biaya penanganan COD ${formatCompactRupiah(t.fee)}`}
          icon={Package}
          tone="purple"
        />
        <Kpi
          label="Voucher Ongkir"
          value={formatCompactRupiah(t.diskon)}
          hint={`${pct(t.diskon, kirim)} dari ongkir + penanganan · ${pct(t.diskon, t.omset)} dari omset · cashback ${formatCompactRupiah(t.cashback)} (${formatNumber(t.cashbackOrders)} order)`}
          icon={Truck}
          tone="amber"
        />
        <Kpi
          label="Free Produk & Hadiah"
          value={`${formatNumber(t.freeProduk + t.hadiah)} pcs`}
          hint={`${formatNumber(t.freeProduk)} pcs free produk · ${formatNumber(t.hadiah)} pcs hadiah (rincian per item di bawah)`}
          icon={Gift}
          tone="emerald"
        />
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
                  <th className="num" title="Order retur / gagal kirim, sudah termasuk di omset (sama dengan sheet Sales)">Retur</th>
                  <th className="num" title="Omset dikurangi order retur">Omset bersih</th>
                  <th className="num">Ongkir</th>
                  <th className="num">Biaya penanganan</th>
                  <th className="num">Voucher ongkir</th>
                  <th className="num" title="Voucher ongkir ÷ (ongkir + biaya penanganan)">% ditanggung</th>
                  <th className="num" title="Voucher ongkir ÷ omset">% omset</th>
                  <th className="num" title="Dari keterangan &quot;CASHBACK 10000&quot;; harga sudah dipotong">Cashback</th>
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
                    <td className="num nowrap">{p.t.retur ? `${formatRupiah(p.t.returOmset)} (${formatNumber(p.t.retur)})` : dash(0)}</td>
                    <td className="num nowrap">{formatRupiah(p.t.omset - p.t.returOmset)}</td>
                    <td className="num nowrap">{formatRupiah(p.t.ongkir)}</td>
                    <td className="num nowrap">{dash(p.t.fee, formatRupiah)}</td>
                    <td className="num nowrap">{formatRupiah(p.t.diskon)}</td>
                    <td className="num">{pct(p.t.diskon, p.t.ongkir + p.t.fee)}</td>
                    <td className="num">{pct(p.t.diskon, p.t.omset)}</td>
                    <td className="num nowrap">{dash(p.t.cashback, formatRupiah)}</td>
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

      <div className="grid-2">
        <GiftTable title="Rekap Free Produk" description="Produk gratis per item dari kolom hadiah." rows={r.gifts.filter((g) => g.product)} />
        <GiftTable title="Rekap Hadiah" description="Merchandise per item (toples, gelas, totebag, dll.)." rows={r.gifts.filter((g) => !g.product)} />
      </div>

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
                <th className="num" title="Order retur / gagal kirim, sudah termasuk di omset (sama dengan sheet Sales)">Retur</th>
                <th className="num" title="Omset dikurangi order retur">Omset bersih</th>
                <th className="num">Ongkir</th>
                <th className="num">Biaya penanganan</th>
                <th className="num">Voucher ongkir</th>
                <th className="num" title="Voucher ongkir ÷ (ongkir + biaya penanganan)">% ditanggung</th>
                <th className="num" title="Voucher ongkir ÷ omset">% omset</th>
                <th className="num" title="Dari keterangan &quot;CASHBACK 10000&quot;; harga sudah dipotong">Cashback</th>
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
                  <td className="num nowrap">{d.t.retur ? `${formatRupiah(d.t.returOmset)} (${formatNumber(d.t.retur)})` : dash(0)}</td>
                  <td className="num nowrap">{dash(d.t.omset - d.t.returOmset, formatRupiah)}</td>
                  <td className="num nowrap">{dash(d.t.ongkir, formatRupiah)}</td>
                  <td className="num nowrap">{dash(d.t.fee, formatRupiah)}</td>
                  <td className="num nowrap">{dash(d.t.diskon, formatRupiah)}</td>
                  <td className="num">{d.t.ongkir + d.t.fee ? pct(d.t.diskon, d.t.ongkir + d.t.fee) : ''}</td>
                  <td className="num">{d.t.omset ? pct(d.t.diskon, d.t.omset) : ''}</td>
                  <td className="num nowrap">{dash(d.t.cashback, formatRupiah)}</td>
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
                <td className="num nowrap">{`${formatRupiah(t.returOmset)} (${formatNumber(t.retur)})`}</td>
                <td className="num nowrap">{formatRupiah(t.omset - t.returOmset)}</td>
                <td className="num nowrap">{formatRupiah(t.ongkir)}</td>
                <td className="num nowrap">{formatRupiah(t.fee)}</td>
                <td className="num nowrap">{formatRupiah(t.diskon)}</td>
                <td className="num">{pct(t.diskon, kirim)}</td>
                <td className="num">{pct(t.diskon, t.omset)}</td>
                <td className="num nowrap">{formatRupiah(t.cashback)}</td>
                <td className="num">{formatNumber(t.freeProduk)}</td>
                <td className="num">{formatNumber(t.hadiah)}</td>
                {hasSp && <td className="num nowrap">{formatRupiah(r.totalSalesPromotion)}</td>}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <p className="muted-small">
        Ongkir = kolom <code>ongkir</code>, biaya penanganan = kolom <code>fee</code> (biaya penanganan COD), voucher ongkir = kolom{' '}
        <code>diskon</code> (potongan ongkir + biaya penanganan yang ditanggung perusahaan, jadi biaya penanganan yang ditanggung sudah termasuk di
        voucher). % ditanggung = voucher ÷ (ongkir + biaya penanganan); sisanya dibayar customer. Cashback diambil dari catatan
        &quot;CASHBACK 10000&quot; di kolom <code>keterangan</code>; harganya sudah dipotong, jadi omset sudah bersih dari cashback. Free produk & hadiah dihitung dari kolom{' '}
        <code>hadiah</code> (mis. &quot;1_Gamamilk Plus Eco; 1_Toples CRM&quot;) dalam pcs. Closing = no. HP unik per hari. Retur = paket retur / gagal kirim
        (data tracking ekspedisi + sheet retur FF), tetap dihitung di omset seperti sheet Sales; angka di kurung = jumlah order.
      </p>
    </>
  );
}

/** Rekap hadiah / free produk per item: jumlah order dan total pcs. */
function GiftTable({ title, description, rows }: { title: string; description: string; rows: GiftRekap[] }) {
  return (
    <Card title={title} description={description}>
      {rows.length === 0 ? (
        <p className="muted-small">Tidak ada di rentang ini.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Order</th>
                <th className="num">Pcs</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.name}>
                  <td>{g.name}</td>
                  <td className="num">{formatNumber(g.orders)}</td>
                  <td className="num">{formatNumber(g.qty)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total ({formatNumber(rows.length)} item)</th>
                <td className="num">{formatNumber(rows.reduce((s, g) => s + g.orders, 0))}</td>
                <td className="num">{formatNumber(rows.reduce((s, g) => s + g.qty, 0))} pcs</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}
