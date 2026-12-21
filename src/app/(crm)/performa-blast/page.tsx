import { Suspense } from 'react';
import { currentOwnFilter } from '@/lib/scope';
import { rangeQuery, readRange, thisMonth } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { connection } from 'next/server';
import Form from 'next/form';
import Link from 'next/link';
import { Download, Percent, Send, Target, Wallet } from 'lucide-react';
import { getDataset } from '@/lib/dataset';
import { blastReport, todayWib, REPORT_PRODUCTS, reportProductLabel } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export default function PerformaBlastPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Performa Blast CRM"
        description="Otomatis tanpa input: data ter-blast dari Jadwal Blasting, closing / box / omset dari data transaksi order CRM, dan spend = voucher ongkir (ongkir + biaya penanganan yang ditanggung) + cashback dari data transaksi."
      />
      <Suspense fallback={<LoadingBlock label="Menghitung performa blast..." />}>
        <Performa searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const ratio = (part: number, whole: number, digits = 1) => (whole > 0 ? formatPercent(part / whole, digits) : '-');
const upsell = (box: number, closing: number) => (closing > 0 ? formatNumber(box / closing, 2) : '-');
const dash = (n: number, fmt = formatNumber) => (n ? fmt(n) : <span className="muted-small">-</span>);

async function Performa({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini
  const sp = await searchParams;
  const range = readRange(sp, thisMonth(todayWib()));
  const produk = REPORT_PRODUCTS.some((p) => p.code === param(sp, 'produk')) ? param(sp, 'produk') : '';
  const r = await blastReport(await getDataset(), range, produk, await currentOwnFilter());

  return (
    <>
      <RangeFilter path="/performa-blast" sp={sp} range={range} today={todayWib()}>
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
          <a className="btn-ghost filter-action" href={`/api/export/performa-blast?${rangeQuery(range)}${produk ? `&produk=${produk}` : ''}`}>
            <Download size={15} /> Export Excel
          </a>
        </Form>
      </RangeFilter>

      {r.data === 0 && (
        <div className="note">
          <span>
            Belum ada data ter-blast di rentang ini, jadi CR belum bisa dihitung. Data ter-blast diambil dari menu{' '}
            <Link className="link" href="/blasting">
              Jadwal Blasting
            </Link>{' '}
            (kolom Data Ter-Blast).
          </span>
        </div>
      )}

      <div className="stats-grid">
        <Kpi label="Data Ter-blast" value={formatNumber(r.data)} hint={`${formatNumber(r.blasts)} kegiatan blast`} icon={Send} />
        <Kpi label="Closing" value={formatNumber(r.t.closing)} hint={`CR ${ratio(r.t.closing, r.data, 2)} · up sell ${upsell(r.t.qty, r.t.closing)}`} icon={Target} tone="emerald" />
        <Kpi label="Omset" value={formatCompactRupiah(r.t.omset)} hint={`${formatNumber(r.t.qty)} box`} icon={Wallet} tone="purple" />
        <Kpi label="CPA" value={ratio(r.spend, r.t.omset)} hint={`Spend ${formatCompactRupiah(r.spend)} ÷ omset`} icon={Percent} tone="amber" />
      </div>

      {!produk && (
        <Card title="Per Produk" description="Data ter-blast menurut produk di Jadwal Blasting; closing dari order CRM produk tsb.">
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>Produk</th>
                  <th className="num">Data ter-blast</th>
                  <th className="num">Closing</th>
                  <th className="num">CR</th>
                  <th className="num">Box</th>
                  <th className="num">Up sell</th>
                  <th className="num">Omset</th>
                </tr>
              </thead>
              <tbody>
                {r.perProduct.map((p) => (
                  <tr key={p.code}>
                    <td>
                      <strong>{reportProductLabel(p.code)}</strong>
                    </td>
                    <td className="num">{dash(p.data)}</td>
                    <td className="num">{formatNumber(p.t.closing)}</td>
                    <td className="num">{ratio(p.t.closing, p.data, 2)}</td>
                    <td className="num">{formatNumber(p.t.qty)}</td>
                    <td className="num">{upsell(p.t.qty, p.t.closing)}</td>
                    <td className="num nowrap">{formatRupiah(p.t.omset)}</td>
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
            <strong>Performa harian · {produk ? reportProductLabel(produk) : 'semua produk'}</strong> · CR = closing ÷ data ter-blast, CPA = spend ÷ omset
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="num">Blast</th>
                <th className="num">Data ter-blast</th>
                <th className="num">Closing</th>
                <th className="num">CR</th>
                <th className="num">Box</th>
                <th className="num">Up sell</th>
                <th className="num">Omset</th>
                <th className="num">Spend</th>
                <th className="num">CPA</th>
              </tr>
            </thead>
            <tbody>
              {r.days.map((d) => (
                <tr key={d.date} className={d.t.orders || d.data ? undefined : 'row-muted'}>
                  <td className="nowrap">{formatDate(d.date)}</td>
                  <td className="num">{dash(d.blasts)}</td>
                  <td className="num">{dash(d.data)}</td>
                  <td className="num">{dash(d.t.closing)}</td>
                  <td className="num">{d.data ? ratio(d.t.closing, d.data, 2) : ''}</td>
                  <td className="num">{dash(d.t.qty)}</td>
                  <td className="num">{d.t.closing ? upsell(d.t.qty, d.t.closing) : ''}</td>
                  <td className="num nowrap">{dash(d.t.omset, formatRupiah)}</td>
                  <td className="num nowrap">{dash(d.spend, formatRupiah)}</td>
                  <td className="num">{d.t.omset ? ratio(d.spend, d.t.omset) : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <td className="num">{formatNumber(r.blasts)}</td>
                <td className="num">{formatNumber(r.data)}</td>
                <td className="num">{formatNumber(r.t.closing)}</td>
                <td className="num">{ratio(r.t.closing, r.data, 2)}</td>
                <td className="num">{formatNumber(r.t.qty)}</td>
                <td className="num">{upsell(r.t.qty, r.t.closing)}</td>
                <td className="num nowrap">{formatRupiah(r.t.omset)}</td>
                <td className="num nowrap">{formatRupiah(r.spend)}</td>
                <td className="num">{ratio(r.spend, r.t.omset)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </>
  );
}
