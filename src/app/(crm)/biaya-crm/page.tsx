import { Suspense } from 'react';
import { connection } from 'next/server';
import Form from 'next/form';
import { Coins, Download, Gift, Receipt, Trash2, Truck } from 'lucide-react';
import { COST_CATEGORIES } from '@/lib/biayaLain';
import { getDataset } from '@/lib/dataset';
import { costReport, monthParam, todayWib } from '@/lib/laporanOtomatis';
import { param, SearchParams } from '@/lib/params';
import { AddCostButton } from '@/components/BiayaCrmForms';
import { AutoSubmitInput } from '@/components/ShellControls';
import { Card, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatRupiah } from '@/utils/formatters';
import { deleteCostAction } from './actions';

export default function BiayaCrmPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Biaya CRM Harian"
        description="Voucher / diskon ongkir, free produk, dan hadiah otomatis dari data transaksi order CRM. Yang dicatat manual hanya biaya di luar itu: Qontak, toples, gelas, Google Drive, pulsa, dll."
      />
      <Suspense fallback={<LoadingBlock label="Menghitung biaya CRM..." />}>
        <Biaya searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const dash = (n: number | undefined, fmt = formatRupiah) => (n ? fmt(n) : <span className="muted-small">-</span>);

async function Biaya({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini
  const sp = await searchParams;
  const month = monthParam(param(sp, 'bulan'));
  const r = await costReport(await getDataset(), month);
  const today = todayWib();
  const usedCategories = COST_CATEGORIES.filter((c) => r.manual[c]);

  return (
    <>
      {/* Tombol popup berisi form sendiri, jadi diletakkan di luar form filter (form tidak boleh bersarang). */}
      <div className="filter-row">
        <Form action="" className="filter-bar">
          <label className="field">
            <span>Bulan</span>
            <AutoSubmitInput type="month" name="bulan" defaultValue={month} />
          </label>
        </Form>
        <div className="toolbar-actions">
          <a className="btn-ghost" href={`/api/export/biaya-crm?bulan=${month}`}>
            <Download size={15} /> Export Excel
          </a>
          <AddCostButton defaultTanggal={today.startsWith(month) ? today : `${month}-01`} />
        </div>
      </div>

      <div className="stats-grid">
        <Kpi label="Total Biaya" value={formatCompactRupiah(r.total)} hint="Diskon ongkir + biaya lain (rupiah)" icon={Coins} />
        <Kpi label="Voucher / Diskon Ongkir" value={formatCompactRupiah(r.auto.diskon)} hint="Otomatis dari data transaksi" icon={Truck} tone="amber" />
        <Kpi label="Free Produk & Hadiah" value={`${formatNumber(r.auto.freeProduk + r.auto.hadiah)} pcs`} hint={`${formatNumber(r.auto.freeProduk)} produk · ${formatNumber(r.auto.hadiah)} merchandise`} icon={Gift} tone="emerald" />
        <Kpi label="Biaya Lain (manual)" value={formatCompactRupiah(r.manualTotal)} hint={`${formatNumber(r.records.length)} catatan bulan ini`} icon={Receipt} tone="purple" />
      </div>

      <section className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>Biaya per hari</strong> · kolom abu-abu otomatis dari data, kolom biaya lain dari catatan manual
          </span>
        </div>
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th className="num auto-col">Diskon ongkir</th>
                <th className="num auto-col">Free produk</th>
                <th className="num auto-col">Hadiah</th>
                {usedCategories.map((c) => (
                  <th key={c} className="num">
                    {c}
                  </th>
                ))}
                <th className="num">Total biaya</th>
              </tr>
            </thead>
            <tbody>
              {r.days.map((d) => (
                <tr key={d.date} className={d.total ? undefined : 'row-muted'}>
                  <td className="nowrap">{formatDate(d.date)}</td>
                  <td className="num nowrap auto-col">{dash(d.auto.diskon)}</td>
                  <td className="num auto-col">{dash(d.auto.freeProduk, formatNumber)}</td>
                  <td className="num auto-col">{dash(d.auto.hadiah, formatNumber)}</td>
                  {usedCategories.map((c) => (
                    <td key={c} className="num nowrap">
                      {dash(d.manual[c])}
                    </td>
                  ))}
                  <td className="num nowrap">
                    <strong>{dash(d.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <td className="num nowrap">{formatRupiah(r.auto.diskon)}</td>
                <td className="num">{formatNumber(r.auto.freeProduk)}</td>
                <td className="num">{formatNumber(r.auto.hadiah)}</td>
                {usedCategories.map((c) => (
                  <td key={c} className="num nowrap">
                    {formatRupiah(r.manual[c] ?? 0)}
                  </td>
                ))}
                <td className="num nowrap">{formatRupiah(r.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <Card title="Catatan Biaya Lain" description="Biaya manual bulan ini. Hapus catatan yang salah lalu catat ulang.">
        {r.records.length === 0 ? (
          <div className="empty">Belum ada biaya lain bulan ini. Klik &quot;Catat Biaya Lain&quot; untuk Qontak, toples, gelas, dll.</div>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Kategori</th>
                  <th className="num">Jumlah</th>
                  <th>Keterangan</th>
                  <th>Dicatat oleh</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {r.records.map((c) => (
                  <tr key={c.id}>
                    <td className="nowrap">{formatDate(c.tanggal)}</td>
                    <td>
                      <span className="pill">{c.kategori}</span>
                    </td>
                    <td className="num nowrap">{formatRupiah(c.jumlah)}</td>
                    <td>{c.keterangan || <span className="muted-small">-</span>}</td>
                    <td>{c.by}</td>
                    <td>
                      <form action={deleteCostAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" className="icon-link" title="Hapus catatan" aria-label={`Hapus ${c.kategori} ${formatDate(c.tanggal)}`}>
                          <Trash2 size={14} />
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <p className="muted-small">
        Diskon ongkir = kolom <code>diskon</code> di data transaksi order CRM (ongkir + fee COD yang ditanggung). Free produk & hadiah dalam pcs
        dari kolom <code>hadiah</code>. Cashback belum tercatat di data transaksi, jadi sementara dicatat manual.
      </p>
    </>
  );
}
