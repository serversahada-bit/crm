import { Suspense } from 'react';
import { connection } from 'next/server';
import Form from 'next/form';
import { Download, MapPin, Package, Users, Wallet } from 'lucide-react';
import { emptyCapaian } from '@/lib/capaian';
import { getDataset } from '@/lib/dataset';
import { REPORT_PRODUCTS, todayWib } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { progresReport } from '@/lib/progresOtomatis';
import { AutoSubmitInput, AutoSubmitSelect } from '@/components/ShellControls';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatCompactRupiah, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export default function ProgresPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Progres CS Harian"
        description="Rekap capaian tim otomatis dari data order (tanpa input): closing / alamat, customer baru vs RO, box, up sell, dan omset per CS. Leads CS akuisisi diambil dari file Progres yang sudah diimpor."
      />
      <Suspense fallback={<LoadingBlock label="Menghitung progres CS..." />}>
        <Progres searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const dash = (n: number, fmt = formatNumber) => (n ? fmt(n) : <span className="muted-small">-</span>);
const DOW = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

async function Progres({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini
  const sp = await searchParams;
  const r = await progresReport(await getDataset(), param(sp, 'bulan'), param(sp, 'tim'), param(sp, 'produk'));
  const today = todayWib();
  const total = r.rows.reduce(
    (t, x) => ({ closing: t.closing + x.total.closing, qty: t.qty + x.total.qty, omset: t.omset + x.total.omset }),
    { closing: 0, qty: 0, omset: 0 },
  );
  const max = Math.max(1, ...r.rows.flatMap((x) => [...x.byKey.values()].map((c) => c.closing)));
  const query = `bulan=${r.month}${r.tim ? `&tim=${r.tim}` : ''}${r.produk ? `&produk=${r.produk}` : ''}`;

  return (
    <>
      <Form action="" className="filter-bar">
        <label className="field">
          <span>Bulan</span>
          <AutoSubmitInput type="month" name="bulan" defaultValue={r.month} />
        </label>
        <label className="field">
          <span>Tim</span>
          <AutoSubmitSelect name="tim" defaultValue={r.tim}>
            <option value="">CRM & CSO</option>
            <option value="CRM">CRM (repeat order)</option>
            <option value="CSO">CSO (akuisisi)</option>
          </AutoSubmitSelect>
        </label>
        <label className="field">
          <span>Produk</span>
          <AutoSubmitSelect name="produk" defaultValue={r.produk}>
            <option value="">Semua produk</option>
            {REPORT_PRODUCTS.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <a className="btn-ghost filter-action" href={`/api/export/progres?${query}`}>
          <Download size={15} /> Export Excel
        </a>
      </Form>

      <div className="stats-grid">
        <Kpi label="Closing / Alamat" value={formatNumber(total.closing)} hint="Customer unik per CS per hari" icon={MapPin} />
        <Kpi label="Box" value={formatNumber(total.qty)} hint={`Up sell ${total.closing ? formatNumber(total.qty / total.closing, 2) : '-'}`} icon={Package} tone="emerald" />
        <Kpi label="Omset" value={formatCompactRupiah(total.omset)} icon={Wallet} tone="purple" />
        <Kpi label="CS Aktif" value={formatNumber(r.rows.length)} hint="CS yang punya order bulan ini" icon={Users} tone="amber" />
      </div>

      <Card title="Rekap per CS" description="Customer baru = pembelian pertama, RO 1 = pembelian ke-2, RO 2+ = ke-3 dst. CR = closing ÷ leads (hanya CS akuisisi yang punya data leads).">
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>CS</th>
                <th>Tim</th>
                <th className="num">Leads</th>
                <th className="num">Closing</th>
                <th className="num">CR</th>
                <th className="num">Baru</th>
                <th className="num">RO 1</th>
                <th className="num">RO 2+</th>
                <th className="num">Box</th>
                <th className="num">Up sell</th>
                <th className="num">Omset</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={`${x.tim}|${x.cs}`}>
                  <td>
                    <strong>{x.cs}</strong>
                  </td>
                  <td>
                    <span className={`pill tone-${x.tim === 'CRM' ? 'success' : 'info'}`}>{x.tim}</span>
                  </td>
                  <td className="num">{dash(x.leads)}</td>
                  <td className="num">
                    <strong>{formatNumber(x.total.closing)}</strong>
                  </td>
                  <td className="num">{x.leads ? formatPercent(x.total.closing / x.leads, 1) : '-'}</td>
                  <td className="num">{dash(x.total.baru)}</td>
                  <td className="num">{dash(x.total.ro1)}</td>
                  <td className="num">{dash(x.total.ro2)}</td>
                  <td className="num">{formatNumber(x.total.qty)}</td>
                  <td className="num">{x.total.closing ? formatNumber(x.total.qty / x.total.closing, 2) : '-'}</td>
                  <td className="num nowrap">{formatRupiah(x.total.omset)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Closing per hari</strong> · makin pekat makin banyak · arahkan kursor ke angka untuk melihat box & omset
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact heat-table">
            <thead>
              <tr>
                <th className="sticky-col">CS</th>
                {r.days.map((d) => {
                  const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
                  return (
                    <th key={d} className={`num${dow === 0 ? ' weekend' : ''}${d === today ? ' today' : ''}`}>
                      {Number(d.slice(8))}
                      <small>{DOW[dow]}</small>
                    </th>
                  );
                })}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={`${x.tim}|${x.cs}`}>
                  <td className="sticky-col nowrap">
                    <strong>{x.cs}</strong> <span className="muted-small">{x.tim}</span>
                  </td>
                  {r.days.map((d) => {
                    const c = x.byKey.get(d) ?? emptyCapaian();
                    return (
                      <td
                        key={d}
                        className="num"
                        title={c.closing ? `${x.cs} · ${d}\n${c.closing} closing · ${c.qty} box · ${formatRupiah(c.omset)}` : undefined}
                        style={c.closing ? { background: `color-mix(in srgb, var(--success) ${12 + Math.round((c.closing / max) * 60)}%, transparent)` } : undefined}
                      >
                        {c.closing || ''}
                      </td>
                    );
                  })}
                  <td className="num">
                    <strong>{formatNumber(x.total.closing)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
