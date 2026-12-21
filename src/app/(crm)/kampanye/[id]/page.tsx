import { Suspense } from 'react';
import Form from 'next/form';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Check, CheckCheck, Download, MessageCircle, Package, Percent, Target, Users } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { getView, toDay } from '@/lib/dataset';
import { getScope, scopeCampaign } from '@/lib/scope';
import { campaignProgress, campaignStatus, findCampaign, isBoughtBefore, loadMembers, MemberResult } from '@/lib/kampanye';
import { CHANNEL_CRM, PRODUCT_FILTERS, PRODUCT_LABEL, titleCase, waLink } from '@/lib/normalize';
import { intParam, param, SearchParams, withParams } from '@/lib/params';
import { SEGMENT_BY_ID } from '@/lib/rfm';
import { AutoSubmitSelect } from '@/components/ShellControls';
import { Card, Empty, Kpi, LoadingBlock, Pagination, SplitBars, StackedBars } from '@/components/ui';
import { formatCompactRupiah, formatDate, formatDays, formatNumber, formatPercent, formatPhone, formatRupiah } from '@/utils/formatters';
import { deleteCampaignAction, resnapshotAction, validateClosingAction } from '../actions';
import { MatchClosingButton } from '@/components/KampanyeForms';
import { isAdminRole } from '@/lib/roles';

const PAGE_SIZE = 50;

export default function KampanyeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <KampanyeDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const NO_CRM = '(tanpa CRM)';

/** CRM pemegang tanpa beda huruf besar/kecil ("indri", "INDRI" -> "Indri"). */
const crmKey = (m: { crm: string }) => (m.crm ? titleCase(m.crm) : NO_CRM);

const SHORT_DATE = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Closing baru per minggu sejak tanggal mulai, dipisah lewat CRM vs channel lain. */
function weeklyClosing(mulai: string, until: string, closed: MemberResult[]) {
  const start = toDay(mulai);
  const weeks = Math.max(1, Math.floor((toDay(until) - start) / 7) + 1);
  const data = Array.from({ length: weeks }, (_, i) => ({
    label: SHORT_DATE.format(new Date((start + i * 7) * 86_400_000)),
    values: { crm: 0, lain: 0 },
  }));
  for (const m of closed) {
    const w = Math.floor((toDay(m.closingDate!) - start) / 7);
    if (data[w]) data[w].values[m.closingChannel === CHANNEL_CRM ? 'crm' : 'lain']++;
  }
  return data;
}

async function KampanyeDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const id = Number((await params).id);
  const sp = await searchParams;
  const campaign = Number.isInteger(id) ? await findCampaign(id) : null;
  if (!campaign) notFound();

  const { ds } = await getView(campaign.produk);
  const isAdmin = isAdminRole((await getCurrentUser())?.role);
  const status = campaignStatus(ds, campaign);
  const progress = campaignProgress(ds, ...scopeCampaign(await getScope(), campaign, await loadMembers(campaign.id))); // CS: pegangannya saja
  const closed = progress.members.filter((m) => m.closingDate);
  const segment = SEGMENT_BY_ID[campaign.segment];
  const productLabel = PRODUCT_FILTERS.find((p) => p.value === campaign.produk)?.label ?? campaign.produk;
  const reached = progress.closing >= progress.needed;

  const tabParam = param(sp, 'tab');
  const tab = tabParam === 'closing' || tabParam === 'valid' || tabParam === 'sebelum' ? tabParam : 'belum';
  const isClosingTab = tab === 'closing' || tab === 'valid';
  const crm = param(sp, 'crm');
  const crmNames = [...new Set(progress.members.map(crmKey))].sort();
  const inTab = (m: MemberResult) =>
    tab === 'closing'
      ? !!m.closingDate && !m.validAt
      : tab === 'valid'
        ? !!m.closingDate && !!m.validAt
        : tab === 'sebelum'
          ? isBoughtBefore(m)
          : !m.closingDate && !isBoughtBefore(m);
  const validCount = progress.members.filter((m) => m.closingDate && m.validAt).length;
  const newestFirst = (a: string, b: string) => (a < b ? 1 : -1);
  const listed = progress.members
    .filter((m) => inTab(m) && (!crm || crmKey(m) === crm))
    .sort((a, b) =>
      isClosingTab
        ? newestFirst(a.closingDate!, b.closingDate!)
        : tab === 'sebelum'
          ? newestFirst(a.boughtBefore!.date, b.boughtBefore!.date)
          : b.spend - a.spend,
    );
  const totalPages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const page = Math.min(intParam(sp, 'page', 1), totalPages);
  const pageRows = listed.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const perCrm = crmNames
    .map((name) => {
      const members = progress.members.filter((m) => crmKey(m) === name && !isBoughtBefore(m));
      const won = members.filter((m) => m.closingDate);
      return {
        name,
        target: members.length,
        closing: won.length,
        omzet: won.reduce((sum, m) => sum + m.closingSpend, 0),
        cr: members.length ? won.length / members.length : 0,
      };
    })
    .sort((a, b) => Number(a.name === NO_CRM) - Number(b.name === NO_CRM) || b.closing - a.closing || b.target - a.target);
  const showAllCrm = param(sp, 'semuacrm') === '1';
  const CRM_LIMIT = 10;
  const crmRows = showAllCrm ? perCrm : perCrm.filter((r, i) => i < CRM_LIMIT || r.name === NO_CRM);
  const hiddenCrm = perCrm.length - crmRows.length;
  const targetRatio = campaign.targetCr / 100;
  // Skala batang CR: target selalu terlihat di tengah-tengah, CR tertinggi tetap muat.
  const crScale = Math.max(targetRatio * 2, ...perCrm.map((r) => r.cr)) || 1;
  const channels = [...closed.reduce((map, m) => map.set(m.closingChannel, (map.get(m.closingChannel) ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .map(([label, value]) => ({ label, value, color: label === CHANNEL_CRM ? 'var(--success)' : 'var(--info)' }));
  const until = campaign.selesai && campaign.selesai < ds.refDate ? campaign.selesai : ds.refDate;

  return (
    <>
      <div className="view-header">
        <div className="view-header-title">
          <Link className="link back" href="/kampanye">
            <ArrowLeft size={15} /> Kampanye Treatment
          </Link>
          <h1>{campaign.nama}</h1>
          <p>
            Segmen <strong style={{ color: segment?.color }}>{segment?.label ?? campaign.segment}</strong> · {productLabel} ·{' '}
            {formatDate(campaign.mulai)} - {campaign.selesai ? formatDate(campaign.selesai) : 'sekarang'} · daftar customer per{' '}
            {formatDate(campaign.snapshotDate)}
          </p>
          <div className="badges">
            <span className={`pill tone-${status === 'Berjalan' ? 'warning' : status === 'Belum mulai' ? 'info' : ''}`}>{status}</span>
            <span className="pill">Data per {formatDate(ds.refDate)}</span>
          </div>
        </div>
        <a className="btn-ghost" href={`/api/export/kampanye/${campaign.id}?tab=${tab}${crm ? `&crm=${encodeURIComponent(crm)}` : ''}`}>
          <Download size={15} /> Export Excel
        </a>
      </div>

      {status === 'Belum mulai' && (
        <div className="note">
          <span>
            Kampanye mulai {formatDate(campaign.mulai)}. Closing dihitung dari order sejak tanggal itu.
            {isAdmin && ' Selama belum mulai, daftar customer bisa diambil ulang dari data terbaru.'}
          </span>
          {isAdmin && (
            <form action={resnapshotAction}>
              <input type="hidden" name="id" value={campaign.id} />
              <button className="link" type="submit">
                Ambil ulang daftar customer →
              </button>
            </form>
          )}
        </div>
      )}

      <div className="stats-grid">
        <Kpi
          label="Target Customer"
          value={formatNumber(progress.target)}
          hint={
            progress.boughtBefore
              ? `${formatNumber(campaign.targetCount)} di daftar, ${formatNumber(progress.boughtBefore)} sudah beli lagi`
              : `Customer ${segment?.label ?? ''} per ${formatDate(campaign.snapshotDate)}`
          }
          icon={Users}
        />
        <Kpi
          label="Closing"
          value={`${formatNumber(progress.closing)} / ${formatNumber(progress.needed)}`}
          hint={`${reached ? 'Target tercapai' : `Butuh ${formatNumber(progress.needed - progress.closing)} closing lagi`} · ${formatNumber(validCount)} sudah dicek valid`}
          icon={Target}
          tone="emerald"
        />
        <Kpi
          label="Conversion Rate"
          value={formatPercent(progress.cr, 2)}
          hint={`Target ${formatNumber(campaign.targetCr, 2)}% · ${formatNumber(progress.viaCrm)} closing lewat CRM`}
          icon={Percent}
          tone="purple"
        />
        <Kpi
          label="Omzet Closing"
          value={formatCompactRupiah(progress.omzet)}
          hint={`${formatNumber(progress.qty)} box/item dari customer closing`}
          icon={Package}
          tone="amber"
        />
      </div>

      {progress.boughtBefore > 0 && (
        <div className="note">
          <span>
            {formatNumber(progress.boughtBefore)} customer di daftar ternyata sudah beli lagi sebelum kampanye mulai ({formatDate(campaign.mulai)})
            atau membeli produk lain selama kampanye, jadi tidak perlu di-treatment / di-blast. Mereka dikeluarkan dari daftar &quot;Belum closing&quot; dan dari target.{' '}
            <Link className="link" href={withParams(`/kampanye/${campaign.id}`, sp, { tab: 'sebelum', page: null })}>
              Lihat daftarnya →
            </Link>
          </span>
        </div>
      )}

      <Card title="Progres Target" description="Order retur / gagal kirim dan order non-customer tidak dihitung sebagai closing.">
        <div className={`progress${reached ? ' done' : ''}`}>
          <div style={{ width: `${Math.min(100, progress.needed ? (progress.closing / progress.needed) * 100 : 0)}%` }} />
        </div>
        <div className="progress-meta">
          <span>
            {formatNumber(progress.closing)} closing ({formatPercent(progress.cr, 2)})
          </span>
          <span>
            Target {formatNumber(progress.needed)} closing ({formatNumber(campaign.targetCr, 2)}% dari {formatNumber(progress.target)})
          </span>
        </div>
      </Card>

      <div className="grid-2-1">
        <Card title="Closing per Minggu" description="Customer closing baru tiap minggu sejak tanggal mulai.">
          {status === 'Belum mulai' ? (
            <Empty>Belum mulai.</Empty>
          ) : (
            <StackedBars
              data={weeklyClosing(campaign.mulai, until, closed)}
              series={[
                { key: 'crm', label: 'Lewat CRM', color: 'var(--success)' },
                { key: 'lain', label: 'Channel lain', color: 'var(--info)' },
              ]}
            />
          )}
        </Card>
        <Card title="Channel Closing" description="Lewat channel apa customer closing (order closing pertama).">
          {closed.length === 0 ? (
            <Empty>Belum ada closing.</Empty>
          ) : (
            <SplitBars items={channels} />
          )}
        </Card>
      </div>

      <Card
        title="Hasil per CRM"
        description={`CRM pemegang customer saat daftar dibuat. Garis abu-abu di kolom CR = target ${formatNumber(campaign.targetCr, 2)}%; hijau = sudah mencapai target.`}
      >
        <div className="table-wrapper">
          <table className="data-table compact crm-result">
            <thead>
              <tr>
                <th>CRM</th>
                <th className="num">Target</th>
                <th className="num">Closing</th>
                <th className="num">Belum closing</th>
                <th>Conversion rate</th>
                <th className="num">Omzet closing</th>
              </tr>
            </thead>
            <tbody>
              {crmRows.map((r) => (
                <tr key={r.name} className={r.name === NO_CRM ? 'row-muted' : undefined}>
                  <td>
                    <Link className="link strong" href={withParams(`/kampanye/${campaign.id}`, sp, { crm: r.name, tab: null, page: null })}>
                      {r.name}
                    </Link>
                  </td>
                  <td className="num">{formatNumber(r.target)}</td>
                  <td className="num">
                    <strong>{formatNumber(r.closing)}</strong>
                  </td>
                  <td className="num">{formatNumber(r.target - r.closing)}</td>
                  <td>
                    <div className="cr-cell">
                      <div className={`cr-track${r.cr >= targetRatio ? ' done' : ''}`}>
                        <div style={{ width: `${Math.min(100, (r.cr / crScale) * 100)}%` }} />
                        <span className="cr-target" style={{ left: `${(targetRatio / crScale) * 100}%` }} />
                      </div>
                      <strong>{formatPercent(r.cr, 1)}</strong>
                    </div>
                  </td>
                  <td className="num nowrap">{r.omzet ? formatRupiah(r.omzet) : '-'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Total</th>
                <td className="num">{formatNumber(progress.target)}</td>
                <td className="num">{formatNumber(progress.closing)}</td>
                <td className="num">{formatNumber(progress.target - progress.closing)}</td>
                <td>
                  <strong>{formatPercent(progress.cr, 1)}</strong>
                </td>
                <td className="num nowrap">{formatRupiah(progress.omzet)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {(hiddenCrm > 0 || showAllCrm) && (
          <div className="card-foot">
            <Link className="link" href={withParams(`/kampanye/${campaign.id}`, sp, { semuacrm: showAllCrm ? null : '1' })} scroll={false}>
              {showAllCrm ? 'Tampilkan 10 CRM teratas saja' : `Tampilkan ${formatNumber(hiddenCrm)} CRM lainnya`} →
            </Link>
          </div>
        )}
      </Card>

      <div className="table-card">
        <Form action="" className="filter-bar boxed">
          <input type="hidden" name="tab" value={tab} />
          <div className="tabs">
            <Link className={`btn-ghost${tab === 'belum' ? ' active' : ''}`} href={withParams(`/kampanye/${campaign.id}`, sp, { tab: null, page: null })}>
              Belum closing ({formatNumber(progress.target - progress.closing)})
            </Link>
            <Link
              className={`btn-ghost${tab === 'closing' ? ' active' : ''}`}
              href={withParams(`/kampanye/${campaign.id}`, sp, { tab: 'closing', page: null })}
            >
              Closing perlu dicek ({formatNumber(progress.closing - validCount)})
            </Link>
            <Link className={`btn-ghost${tab === 'valid' ? ' active' : ''}`} href={withParams(`/kampanye/${campaign.id}`, sp, { tab: 'valid', page: null })}>
              Closing valid ({formatNumber(validCount)})
            </Link>
            {progress.boughtBefore > 0 && (
              <Link
                className={`btn-ghost${tab === 'sebelum' ? ' active' : ''}`}
                href={withParams(`/kampanye/${campaign.id}`, sp, { tab: 'sebelum', page: null })}
              >
                Sudah beli lagi ({formatNumber(progress.boughtBefore)})
              </Link>
            )}
          </div>
          <label className="field">
            <span>CRM</span>
            <AutoSubmitSelect name="crm" defaultValue={crm}>
              <option value="">Semua CRM</option>
              {crmNames.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
        </Form>

        <div className="table-toolbar">
          <span>
            <strong>{formatNumber(listed.length)}</strong> customer{' '}
            {tab === 'closing'
              ? 'closing yang belum dicocokkan dengan closingan tim, terbaru di atas'
              : tab === 'valid'
                ? 'closing yang sudah dicocokkan & valid'
                : tab === 'sebelum'
                ? 'sudah beli lagi sebelum kampanye mulai / beli produk lain selama kampanye (tidak perlu di-treatment), terbaru di atas'
                : 'belum closing, urut total belanja terbesar'}
          </span>
          {isAdmin && tab === 'closing' && (
            <div className="toolbar-actions">
              <MatchClosingButton campaignId={campaign.id} />
              {pageRows.length > 0 && (
                <form action={validateClosingAction}>
                  <input type="hidden" name="id" value={campaign.id} />
                  {pageRows.map((m) => (
                    <input key={m.phone} type="hidden" name="hp" value={m.phone} />
                  ))}
                  <button className="btn-ghost" type="submit">
                    <CheckCheck size={15} /> Tandai {formatNumber(pageRows.length)} di halaman ini valid
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        {pageRows.length === 0 ? (
          <Empty>Tidak ada customer untuk filter ini.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Customer</th>
                  {!isClosingTab && (
                    <>
                      <th>Terakhir beli sebelum kampanye</th>
                      <th className="num">Order</th>
                      <th className="num">Total belanja</th>
                    </>
                  )}
                  <th>CRM</th>
                  {isClosingTab ? (
                    <>
                      <th>Closing</th>
                      <th>Channel / CS</th>
                      <th className="num">Box</th>
                      <th className="num">Omzet closing</th>
                      <th>Cek</th>
                    </>
                  ) : tab === 'sebelum' ? (
                    <th>Beli lagi</th>
                  ) : (
                    <th>Hubungi</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((m) => (
                  <tr key={m.phone}>
                    <td>
                      <Link className="link strong" href={`/customers/${m.phone}?produk=${campaign.produk}`}>
                        {m.name || '(tanpa nama)'}
                      </Link>
                      <div className="muted-small">
                        {formatPhone(m.phone)} · {m.kota || '-'}
                      </div>
                    </td>
                    {!isClosingTab && (
                      <>
                        <td className="nowrap">
                          {m.lastDate ? formatDate(m.lastDate) : '-'}
                          {m.lastDate && (
                            <div className="muted-small">{formatDays(toDay(campaign.snapshotDate) - toDay(m.lastDate))} sebelum daftar dibuat</div>
                          )}
                        </td>
                        <td className="num">{formatNumber(m.orders)}</td>
                        <td className="num nowrap">{formatRupiah(m.spend)}</td>
                      </>
                    )}
                    <td>{m.crm ? crmKey(m) : '-'}</td>
                    {isClosingTab ? (
                      <>
                        <td className="nowrap">
                          {formatDate(m.closingDate!)}
                          <div className="muted-small">{m.closingOrders.map((o) => o.id).join(', ')}</div>
                        </td>
                        <td>
                          {m.closingChannel}
                          <div className="muted-small">{m.closingCs}</div>
                        </td>
                        <td className="num">{formatNumber(m.closingQty)}</td>
                        <td className="num nowrap">{formatRupiah(m.closingSpend)}</td>
                        <td className="nowrap">
                          {m.validAt ? (
                            <>
                              <span className="pill tone-success">Valid</span>
                              <div className="muted-small">
                                {m.validBy} · {formatDate(m.validAt)}
                              </div>
                            </>
                          ) : null}
                          {isAdmin && (
                            <form action={validateClosingAction}>
                              <input type="hidden" name="id" value={campaign.id} />
                              <input type="hidden" name="hp" value={m.phone} />
                              <input type="hidden" name="valid" value={m.validAt ? '0' : '1'} />
                              <button className={m.validAt ? 'link muted-link' : 'btn-ghost btn-sm'} type="submit">
                                {m.validAt ? 'Batalkan' : <><Check size={14} /> Valid</>}
                              </button>
                            </form>
                          )}
                        </td>
                      </>
                    ) : tab === 'sebelum' ? (
                      <td className="nowrap">
                        {formatDate(m.boughtBefore!.date)}
                        <div className="muted-small">
                          {PRODUCT_LABEL[m.boughtBefore!.product]} · {m.boughtBefore!.cs}
                        </div>
                      </td>
                    ) : (
                      <td>
                        <a
                          className="wa"
                          target="_blank"
                          rel="noreferrer"
                          href={waLink(m.phone, `Halo kak ${m.name}, semoga sehat selalu. Sudah lama tidak order ${productLabel}, bagaimana kabarnya kak?`)}
                        >
                          <MessageCircle size={14} /> WhatsApp
                        </a>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} totalPages={totalPages} href={(p) => withParams(`/kampanye/${campaign.id}`, sp, { page: p })} />
      </div>

      {isAdmin && (
        <details className="note">
          <summary>Hapus kampanye</summary>
          <form action={deleteCampaignAction}>
            <input type="hidden" name="id" value={campaign.id} />
            <span>Kampanye dan daftar customernya akan dihapus permanen. Data order tidak terpengaruh. </span>
            <button className="link" type="submit" style={{ color: 'var(--danger)' }}>
              Ya, hapus kampanye ini
            </button>
          </form>
        </details>
      )}
    </>
  );
}
