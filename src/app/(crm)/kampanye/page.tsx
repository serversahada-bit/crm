import { Suspense } from 'react';
import { connection } from 'next/server';
import Link from 'next/link';
import { SearchParams } from '@/lib/params';
import { addDays, readRange } from '@/lib/range';
import { RangeFilter } from '@/components/RangeFilter';
import { todayWib } from '@/lib/laporanOtomatis';
import { START_DATE } from '@/lib/config';
import { getCurrentUser } from '@/lib/auth';
import { getView } from '@/lib/dataset';
import { getScope, scopeCampaign, scopeView } from '@/lib/scope';
import { campaignProgress, campaignStatus, listCampaigns, loadMembers } from '@/lib/kampanye';
import { DEFAULT_PRODUCT_FILTER, PRODUCT_FILTERS } from '@/lib/normalize';
import { SEGMENT_BY_ID, SEGMENTS } from '@/lib/rfm';
import { Empty, LoadingBlock, PageHeader } from '@/components/ui';
import { KampanyeSheet } from '@/components/KampanyeForms';
import { formatDate, formatNumber, formatPercent } from '@/utils/formatters';
import { isAdminRole } from '@/lib/roles';

export default function KampanyePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <>
      <PageHeader
        title="Kampanye Treatment"
        description="Pantau hasil treatment satu segmen RFM: berapa customer di segmen tsb yang closing lagi sejak kampanye dimulai, dibandingkan target CR."
      />
      <Suspense fallback={<LoadingBlock />}>
        <KampanyeList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const STATUS_TONE = { 'Belum mulai': 'info', Berjalan: 'warning', Selesai: '' } as const;

/** Tanggal 1 bulan depan, default tanggal mulai kampanye. */
function nextMonthStart(): string {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth() + 1, 1)).toISOString().slice(0, 10);
}

async function KampanyeList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection(); // dihitung per request: memakai tanggal hari ini (filter rentang)
  const sp = await searchParams;
  const today = todayWib();
  // Default semua kampanye (termasuk yang belum mulai); bila rentang diisi, hanya kampanye yang periodenya bersinggungan.
  const range = readRange(sp, { dari: START_DATE, sampai: addDays(today, 365) });
  const [{ ds, view: allView }, scope] = await Promise.all([getView(DEFAULT_PRODUCT_FILTER), getScope()]);
  const view = scopeView(allView, scope);
  const isAdmin = isAdminRole((await getCurrentUser())?.role);
  const campaigns = (await listCampaigns()).filter((c) => c.mulai <= range.sampai && (!c.selesai || c.selesai >= range.dari));
  const rows = await Promise.all(
    campaigns.map(async (c) => {
      await getView(c.produk); // pastikan data produk kampanye sudah dihitung
      // CS: progres dari customer pegangannya saja
      return { c, status: campaignStatus(ds, c), progress: campaignProgress(ds, ...scopeCampaign(scope, c, await loadMembers(c.id))) };
    }),
  );
  const segmentCounts = new Map<string, number>();
  // Sama dengan isi daftar kampanye: customer yang baru beli produk lain tidak dihitung.
  for (const c of view.customers) if (!c.boughtRecently) segmentCounts.set(c.segment, (segmentCounts.get(c.segment) ?? 0) + 1);

  return (
    <>
    <RangeFilter path="/kampanye" sp={sp} range={range} today={today} allFrom={START_DATE} note="kampanye yang berjalan di rentang ini" />
    <section className="table-card">
      {!isAdmin && (
        <div className="table-toolbar">
          <span>
            <strong>{rows.length}</strong> kampanye · data per {formatDate(ds.refDate)}
          </span>
        </div>
      )}
      {isAdmin ? (
        <KampanyeSheet
          summary={
            <>
              <strong>{rows.length}</strong> kampanye · data per {formatDate(ds.refDate)}
            </>
          }
          campaigns={rows.map(({ c }) => ({
            id: c.id,
            nama: c.nama,
            segmen: c.segment,
            produk: c.produk,
            mulai: c.mulai,
            selesai: c.selesai,
            targetCr: c.targetCr,
          }))}
          stats={Object.fromEntries(
            rows.map(({ c, status, progress }) => [
              c.id,
              { target: progress.target, closing: progress.closing, needed: progress.needed, cr: progress.cr, status },
            ]),
          )}
          segments={SEGMENTS.map((s) => ({ id: s.id, label: s.label, count: segmentCounts.get(s.id) ?? 0 }))}
          defaults={{ segmen: 'cant_lose', produk: DEFAULT_PRODUCT_FILTER, mulai: nextMonthStart(), targetCr: '2,5' }}
        />
      ) : rows.length === 0 ? (
        <Empty>Belum ada kampanye.</Empty>
      ) : (
        <div className="table-wrapper">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Kampanye</th>
                <th>Periode</th>
                <th className="num">Target</th>
                <th className="num">Closing</th>
                <th className="num">CR</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, status, progress }) => (
                <tr key={c.id}>
                  <td>
                    <Link className="link strong" href={`/kampanye/${c.id}`}>
                      {c.nama}
                    </Link>
                    <div className="muted-small">
                      {SEGMENT_BY_ID[c.segment]?.label ?? c.segment} · {PRODUCT_FILTERS.find((p) => p.value === c.produk)?.label}
                    </div>
                  </td>
                  <td className="nowrap">
                    {formatDate(c.mulai)} - {c.selesai ? formatDate(c.selesai) : 'sekarang'}
                  </td>
                  <td className="num">{formatNumber(progress.target)}</td>
                  <td className="num">
                    {formatNumber(progress.closing)} / {formatNumber(progress.needed)}
                  </td>
                  <td className="num nowrap">
                    <strong>{formatPercent(progress.cr, 2)}</strong>
                    <div className="muted-small">target {formatNumber(c.targetCr, 2)}%</div>
                  </td>
                  <td>
                    <span className={`pill tone-${STATUS_TONE[status]}`}>{status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
    </>
  );
}
