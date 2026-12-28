import { Suspense } from 'react';
import { connection } from 'next/server';
import { inRange, rangeQuery, readRange } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { todayWib } from '@/lib/laporanOtomatis';
import { START_DATE } from '@/lib/config';
import Form from 'next/form';
import Link from 'next/link';
import { MessageCircle, PackageX, RefreshCw, Trash2, UserX, Wallet } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { memo, monthLabel, ReturOrder } from '@/lib/dataset';
import { getScopedView, ownName, ownPhones } from '@/lib/scope';
import { CHANNEL_CRM, CHANNEL_CSO, DEFAULT_PRODUCT_FILTER, PRODUCT_FILTERS, PRODUCT_LABEL, waLink } from '@/lib/normalize';
import { intParam, param, SearchParams, withParams } from '@/lib/params';
import { listFu } from '@/lib/returFu';
import { FU_STATUSES, fuInfo, FuRecord } from '@/lib/returFuForm';
import { listSources, ReturSource } from '@/lib/returSheet';
import { AddReturSourceButton } from '@/components/ReturForms';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Card, Empty, HBars, Kpi, LoadingBlock, PageHeader, Pagination, ProductSelect } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatNumber, formatPercent, formatPhone, formatRupiah } from '@/utils/formatters';
import { deleteSourceAction, saveFuAction, syncNowAction } from './actions';
import { isAdminRole } from '@/lib/roles';

const START_FROM = START_DATE; // data order paling awal yang dimuat
const PAGE_SIZE = 50;

export default function ReturPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Customer Retur"
        description="Order yang paketnya retur atau gagal kirim menurut data tracking ekspedisi dan sheet retur admin / FF. Order ini tidak dihitung sebagai pembelian, sehingga tidak menambah jumlah customer baru, total customer, maupun omzet di analisa customer. Di laporan omset (Omset & Promo, Performa Blast, Progres, Data Final) order retur tetap dihitung, sama dengan sheet Sales. CS mencatat hasil follow-up langsung di daftar bawah."
      />
      <Suspense fallback={<LoadingBlock />}>
        <Retur searchParams={searchParams} />
      </Suspense>
    </>
  );
}

type Divisi = 'CSO' | 'CRM';
const DIVISI_OF: Record<string, Divisi> = { [CHANNEL_CSO]: 'CSO', [CHANNEL_CRM]: 'CRM' };

/** Rasio retur = order retur ÷ (order retur + order terkirim) pada kelompok yang sama. */
interface Rate {
  retur: number;
  total: number;
}
const rateOf = (r: Rate) => (r.total ? r.retur / r.total : 0);
const add = (map: Map<string, Rate>, key: string, retur: boolean) => {
  let r = map.get(key);
  if (!r) map.set(key, (r = { retur: 0, total: 0 }));
  r.total++;
  if (retur) r.retur++;
};

/** Persen retur dengan warna: makin tinggi makin merah. */
function RatePill({ r }: { r: Rate }) {
  const v = rateOf(r);
  const tone = v >= 0.05 ? 'danger' : v >= 0.025 ? 'warning' : 'success';
  return r.total ? <span className={`pill tone-${tone}`}>{formatPercent(v, 1)}</span> : <span className="muted-small">-</span>;
}

function countBy(rows: ReturOrder[], key: (r: ReturOrder) => string): [string, number][] {
  const map = new Map<string, number>();
  for (const r of rows) map.set(key(r) || '(tanpa keterangan)', (map.get(key(r) || '(tanpa keterangan)') ?? 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

async function Retur({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini (filter rentang)
  const sp = await searchParams;
  const produk = param(sp, 'produk', DEFAULT_PRODUCT_FILTER);
  // Rentang tanggal order; default semua data (sejak 2023).
  const today = todayWib();
  const range = readRange(sp, { dari: START_FROM, sampai: today });
  const rangeKey = rangeQuery(range);
  const sumber = param(sp, 'sumber', 'semua');
  const status = param(sp, 'status');
  const cs = param(sp, 'cs');
  const fu = param(sp, 'fu'); // '' | 'belum' | FuStatus
  const [{ ds, view, scope }, fuMap, sources, user] = await Promise.all([getScopedView(produk), listFu(), listSources(), getCurrentUser()]);
  // CS: hanya retur yang dia layani atau milik customer pegangannya.
  const own = await ownPhones(scope);
  const mine = (r: ReturOrder) => !own || ownName(scope, r.cs) || own.has(r.phone);
  const isAdmin = isAdminRole(user?.role);

  const codes = PRODUCT_FILTERS.find((p) => p.value === produk)?.codes;
  // Customer yang punya minimal 1 order sukses (semua produk); sisanya tidak dihitung sebagai customer.
  const isCustomer = (phone: string) => ds.ordersByPhone.has(phone);
  const base = ds.returns.filter(
    (r) =>
      mine(r) &&
      (!codes || codes.includes(r.product)) &&
      inRange(r.date, range) &&
      (sumber === 'semua' || DIVISI_OF[r.channel] === sumber.toUpperCase()),
  );
  const rows = base
    .filter(
      (r) =>
        (!cs || r.cs === cs) &&
        (!status || (status === 'bukan' ? !isCustomer(r.phone) : isCustomer(r.phone))) &&
        (!fu || (fu === 'belum' ? !fuMap.has(r.id) : fuMap.get(r.id)?.status === fu)),
    )
    .reverse();
  const belumFu = rows.filter((r) => !fuMap.has(r.id)).length;

  const phones = new Set(base.map((r) => r.phone));
  const notCustomer = [...phones].filter((p) => !isCustomer(p)).length;
  const lostValue = base.reduce((s, r) => s + r.total, 0);
  // Rasio retur order CSO pada periode & produk yang sama.
  const delivered = memo(
    view,
    `retur-cso|${rangeKey}|${scope.key}`,
    () => view.orders.filter((o) => o.channel === CHANNEL_CSO && inRange(o.date, range)).length,
  );
  const csoReturns = base.filter((r) => r.channel === CHANNEL_CSO).length;

  // Rasio retur per bulan & divisi, dan per CS: semua order (terkirim + retur) produk & rentang tanggal yang difilter.
  const rates = memo(view, `retur-rasio|${rangeKey}|${scope.key}`, () => {
    const byMonth = new Map<string, Rate>(); // "bulan|divisi"
    const byCs = new Map<string, Rate>(); // "cs|divisi"
    const count = (o: { month: number; channel: string; cs: string; date: string }, retur: boolean) => {
      const divisi = DIVISI_OF[o.channel];
      if (!divisi || !inRange(o.date, range)) return;
      add(byMonth, `${o.month}|${divisi}`, retur);
      if (o.cs !== '-') add(byCs, `${o.cs}|${divisi}`, retur);
    };
    for (const o of view.orders) count(o, false);
    for (const r of ds.returns) if (mine(r) && (!codes || codes.includes(r.product))) count(r, true);
    return { byMonth, byCs };
  });
  const months = [...new Set([...rates.byMonth.keys()].map((k) => +k.split('|')[0]))].sort((a, b) => b - a).slice(0, 13);
  const monthRate = (m: number, d: Divisi) => rates.byMonth.get(`${m}|${d}`) ?? { retur: 0, total: 0 };
  const csRows = [...rates.byCs.entries()]
    .map(([key, r]) => {
      const [name, divisi] = key.split('|') as [string, Divisi];
      return { name, divisi, ...r };
    })
    .filter((r) => r.total >= 20 && (sumber === 'semua' || r.divisi === sumber.toUpperCase()))
    .sort((a, b) => b.retur - a.retur)
    .slice(0, 15);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(intParam(sp, 'page', 1), totalPages);
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <RangeFilter path="/retur" sp={sp} range={range} today={today} allFrom={START_FROM} drop={['tahun']}>
        <Form action="" className="filter-bar">
          <input type="hidden" name="dari" value={range.dari} />
          <input type="hidden" name="sampai" value={range.sampai} />
          <ProductSelect value={produk} />
          <label className="field">
            <span>Divisi</span>
            <AutoSubmitSelect name="sumber" defaultValue={sumber}>
              <option value="semua">Semua divisi</option>
              <option value="cso">CSO (iklan / WA)</option>
              <option value="crm">CRM (repeat order)</option>
            </AutoSubmitSelect>
          </label>
          <label className="field">
            <span>Status customer</span>
            <AutoSubmitSelect name="status" defaultValue={status}>
              <option value="">Semua</option>
              <option value="bukan">Belum pernah terima paket (tidak dihitung customer)</option>
              <option value="customer">Sudah jadi customer (ada order sukses)</option>
            </AutoSubmitSelect>
          </label>
          <label className="field">
            <span>CS</span>
            <AutoSubmitSelect name="cs" defaultValue={cs}>
              <option value="">Semua CS</option>
              {countBy(base, (r) => r.cs)
                .filter(([k]) => k !== '-')
                .map(([k]) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
            </AutoSubmitSelect>
          </label>
          <label className="field">
            <span>Follow-up</span>
            <AutoSubmitSelect name="fu" defaultValue={fu}>
              <option value="">Semua</option>
              <option value="belum">Belum di-FU</option>
              {FU_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
        </Form>
      </RangeFilter>

      <div className="stats-grid">
        <Kpi label="Order Retur / Gagal Kirim" value={formatNumber(base.length)} hint={`${formatNumber(phones.size)} no. HP`} icon={PackageX} tone="amber" />
        <Kpi
          label="Tidak Dihitung Customer"
          value={formatNumber(notCustomer)}
          hint="No. HP yang semua ordernya retur / gagal kirim"
          icon={UserX}
          tone="purple"
        />
        <Kpi
          label="Rasio Retur CSO"
          value={formatPercent(csoReturns + delivered ? csoReturns / (csoReturns + delivered) : 0)}
          hint={`${formatNumber(csoReturns)} dari ${formatNumber(csoReturns + delivered)} order CSO`}
          icon={PackageX}
        />
        <Kpi label="Nilai Order Retur" value={formatCompactRupiah(lostValue)} hint="Tidak masuk omzet customer" icon={Wallet} tone="emerald" />
      </div>

      <div className="note">
        <span>
          Customer yang semua ordernya retur / gagal kirim dan <strong>belum pernah dikirim ulang (resend) dengan sukses</strong> tidak masuk
          Data Customer (lihat kotak &quot;Tidak Dihitung Customer&quot;). Begitu ada 1 order yang sampai, baru dihitung sebagai customer.
        </span>
      </div>

      <ReturSources sources={sources} isAdmin={isAdmin} />

      <Card
        title="Rasio Retur per Bulan"
        description="Order retur ÷ semua order (terkirim + retur) per divisi. Hijau < 2,5%, kuning < 5%, merah ≥ 5%. Bulan yang sheet retur FF-nya belum ditambahkan bisa masih 0%."
      >
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>Bulan</th>
                  <th className="num">Retur CSO</th>
                  <th className="num">% CSO</th>
                  <th className="num">Retur CRM</th>
                  <th className="num">% CRM</th>
                  <th className="num">% Total</th>
                </tr>
              </thead>
              <tbody>
                {months.map((m) => {
                  const cso = monthRate(m, 'CSO');
                  const crm = monthRate(m, 'CRM');
                  return (
                    <tr key={m}>
                      <td className="nowrap">{monthLabel(m)}</td>
                      <td className="num">
                        {formatNumber(cso.retur)} <span className="muted-small">/ {formatNumber(cso.total)}</span>
                      </td>
                      <td className="num">
                        <RatePill r={cso} />
                      </td>
                      <td className="num">
                        {formatNumber(crm.retur)} <span className="muted-small">/ {formatNumber(crm.total)}</span>
                      </td>
                      <td className="num">
                        <RatePill r={crm} />
                      </td>
                      <td className="num">
                        <RatePill r={{ retur: cso.retur + crm.retur, total: cso.total + crm.total }} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
      </Card>

      <div className="grid-2">
        <Card title="Rasio Retur per CS" description="15 CS dengan retur terbanyak (min. 20 order). Divisi dari channel order yang ditangani.">
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>CS</th>
                  <th>Divisi</th>
                  <th className="num">Order</th>
                  <th className="num">Retur</th>
                  <th className="num">% Retur</th>
                </tr>
              </thead>
              <tbody>
                {csRows.map((r) => (
                  <tr key={`${r.name}|${r.divisi}`}>
                    <td>
                      <Link className="link strong" href={withParams('/retur', sp, { cs: r.name, page: null })}>
                        {r.name}
                      </Link>
                    </td>
                    <td>
                      <span className={`pill tone-${r.divisi === 'CRM' ? 'success' : 'info'}`}>{r.divisi}</span>
                    </td>
                    <td className="num">{formatNumber(r.total)}</td>
                    <td className="num">{formatNumber(r.retur)}</td>
                    <td className="num">
                      <RatePill r={r} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Alasan Retur" description="Keterangan dari ekspedisi (10 terbanyak).">
          <HBars items={countBy(base, (r) => r.reason).slice(0, 10).map(([label, value]) => ({ label, value }))} color="var(--danger)" />
        </Card>
      </div>


      <div className="table-card">
        <div className="table-toolbar">
          <span>
            <strong>{formatNumber(rows.length)}</strong> order retur / gagal kirim, terbaru di atas ·{' '}
            <Link className="link" href={withParams('/retur', sp, { fu: 'belum', page: null })}>
              {formatNumber(belumFu)} belum di-FU
            </Link>
          </span>
        </div>
        {pageRows.length === 0 ? (
          <Empty>Tidak ada order retur untuk filter ini.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Customer</th>
                  <th>Produk</th>
                  <th className="num">Total</th>
                  <th>CS</th>
                  <th>Keterangan</th>
                  <th>Status customer</th>
                  <th>Follow-up CS</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r, i) => {
                  const customer = isCustomer(r.phone);
                  return (
                    <tr key={`${r.id}-${i}`}>
                      <td className="nowrap">{formatDate(r.date)}</td>
                      <td>
                        {customer ? (
                          <Link className="link strong" href={`/customers/${r.phone}?produk=all`}>
                            {r.name || '(tanpa nama)'}
                          </Link>
                        ) : (
                          <strong>{r.name || '(tanpa nama)'}</strong>
                        )}
                        <div className="muted-small">
                          <a className="wa" href={waLink(r.phone)} target="_blank" rel="noreferrer">
                            <MessageCircle size={12} /> {formatPhone(r.phone)}
                          </a>{' '}
                          · {r.kota || '-'}
                        </div>
                      </td>
                      <td>{PRODUCT_LABEL[r.product]}</td>
                      <td className="num nowrap">{formatRupiah(r.total)}</td>
                      <td>{r.cs}</td>
                      <td>
                        <span className={`pill tone-${r.kind === 'Retur' ? 'danger' : 'warning'}`}>{r.kind}</span>
                        {r.reason && <div className="muted-small">{r.reason}</div>}
                      </td>
                      <td>
                        <span className={`pill tone-${customer ? 'success' : 'danger'}`}>
                          {customer ? 'Sudah jadi customer' : 'Tidak dihitung'}
                        </span>
                      </td>
                      <td>
                        <FuCell r={r} record={fuMap.get(r.id)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} href={(p) => withParams('/retur', sp, { page: p })} />
      </div>
    </>
  );
}

/** Sheet retur admin / FF yang dibaca CRM: status sinkron terakhir; admin bisa menambah, menghapus, dan sinkron ulang. */
function ReturSources({ sources, isAdmin }: { sources: ReturSource[]; isAdmin: boolean }) {
  return (
    <Card
      title="Sumber Data Retur (Sheet Admin / FF)"
      description="Resi di sheet ini dihitung retur dan dibaca ulang otomatis setiap data dimuat ulang (±10 menit), jadi update dari admin langsung ikut masuk. Data tracking ekspedisi tetap dipakai untuk bulan-bulan sebelumnya."
    >
      {isAdmin && (
        <div className="toolbar-actions" style={{ marginBottom: '0.75rem' }}>
          <AddReturSourceButton />
          {sources.length > 0 && (
            <form action={syncNowAction}>
              <button type="submit" className="btn-ghost">
                <RefreshCw size={15} /> Baca ulang semua sheet
              </button>
            </form>
          )}
        </div>
      )}
      {sources.length === 0 ? (
        <p className="muted-small">
          Belum ada sheet retur yang ditambahkan.{' '}
          {isAdmin ? 'Klik "Tambah link sheet retur" dan tempel link sheet retur bulanan dari admin / FF.' : 'Minta admin menambahkan link sheet retur bulanan dari admin / FF.'}
        </p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Sheet</th>
                <th className="num">Resi retur</th>
                <th>Sinkron terakhir</th>
                <th>Status</th>
                {isAdmin && <th />}
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id}>
                  <td>
                    <a className="link strong" href={s.url} target="_blank" rel="noreferrer">
                      {s.label}
                    </a>
                    <div className="muted-small">ditambahkan {s.by || '-'}</div>
                  </td>
                  <td className="num">{formatNumber(s.resiCount)}</td>
                  <td className="nowrap">{s.syncedAt ? `${formatDate(s.syncedAt.slice(0, 10))} ${s.syncedAt.slice(11, 16)}` : '-'}</td>
                  <td>
                    {s.error ? (
                      <>
                        <span className="pill tone-danger">Gagal dibaca</span>
                        <div className="muted-small">{s.error}</div>
                      </>
                    ) : (
                      <span className="pill tone-success">OK</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td>
                      <form action={deleteSourceAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <button type="submit" className="link muted-link" title="Hapus sumber ini (resi retur dari sheet ini ikut dihapus)">
                          <Trash2 size={14} />
                        </button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Status & catatan follow-up satu order retur. Status langsung tersimpan saat dipilih; catatan disimpan dengan Enter / Simpan. */
function FuCell({ r, record }: { r: ReturOrder; record: FuRecord | undefined }) {
  return (
    <form action={saveFuAction} className="fu-form">
      <input type="hidden" name="kode" value={r.id} />
      <input type="hidden" name="hp" value={r.phone} />
      <AutoSubmitSelect name="status" defaultValue={record?.status ?? ''} aria-label="Status follow-up">
        <option value="">Belum di-FU</option>
        {FU_STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </AutoSubmitSelect>
      <div className="fu-note">
        <input className="input-text" name="catatan" defaultValue={record?.catatan ?? ''} placeholder="Catatan (Enter untuk simpan)" maxLength={300} />
        <button type="submit" className="btn-ghost btn-sm">
          Simpan
        </button>
      </div>
      {record && (
        <div className="muted-small">
          <span className={`pill tone-${fuInfo(record.status).tone}`}>{fuInfo(record.status).label}</span> {record.by} ·{' '}
          {formatDate(record.at.slice(0, 10))}
        </div>
      )}
    </form>
  );
}
