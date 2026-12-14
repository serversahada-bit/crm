import { Suspense } from 'react';
import Link from 'next/link';
import { CalendarOff, Clock, Send, Shuffle, Users } from 'lucide-react';
import { requireAdmin } from '@/lib/auth';
import { DISTRIBUTION_START, DISTRIBUTION_WAIT_DAYS } from '@/lib/config';
import { csOptions } from '@/lib/customerQuery';
import { getView } from '@/lib/dataset';
import { nowWib } from '@/lib/db';
import { getMode, isAvailable, listTeam, pendingCustomers, proposeDistribution } from '@/lib/pembagian';
import { Card, Empty, Kpi, LoadingBlock, PageHeader } from '@/components/ui';
import { AddMemberButton, MemberSettingsButton, MoveCustomersButton } from '@/components/PembagianForms';
import { ruleLabel } from '@/lib/pembagianRules';
import { formatDate, formatNumber, formatPercent, formatPhone } from '@/utils/formatters';
import { distributeNow, removeMember, setModeAction, toggleMember } from './actions';

export default function PembagianPage() {
  return (
    <>
      <PageHeader
        title="Pembagian Customer ke CRM"
        description={`Customer baru dari CSO (order pertama lewat iklan / WA sejak ${formatDate(DISTRIBUTION_START)}) dibagikan ke tim CRM. Semi otomatis: jatah harian tiap anggota sesuai porsinya, anggota yang cuti / sakit dilewati.`}
      />
      <Suspense fallback={<LoadingBlock />}>
        <Pembagian />
      </Suspense>
    </>
  );
}

async function Pembagian() {
  await requireAdmin();
  const { ds, view } = await getView('all');
  const [team, mode, { proposals, available }] = await Promise.all([listTeam(), getMode(), proposeDistribution(ds)]);
  const pending = pendingCustomers(ds);
  const assigned = [...ds.assignments.values()].filter((a) => a.firstDate >= DISTRIBUTION_START);
  const today = nowWib().slice(0, 10);
  const thisMonth = today.slice(0, 7);

  const perCrm = new Map<string, { total: number; month: number; today: number; ro: number }>();
  for (const a of assigned) {
    let s = perCrm.get(a.crm);
    if (!s) perCrm.set(a.crm, (s = { total: 0, month: 0, today: 0, ro: 0 }));
    s.total++;
    if (a.at.startsWith(thisMonth)) s.month++;
    if (a.at.startsWith(today)) s.today++;
    if ((view.byPhone.get(a.phone)?.orders ?? 0) > 1) s.ro++;
  }
  const allTotal = new Map<string, number>();
  for (const a of ds.assignments.values()) allTotal.set(a.crm, (allTotal.get(a.crm) ?? 0) + 1);
  // Anggota tim dulu, lalu nama lain yang pernah menerima pembagian (riwayat, mis. anggota yang sudah dihapus).
  const others = [...perCrm.keys()].filter((n) => !team.some((m) => m.nama === n));
  const recent = [...assigned].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 30);
  const ready = proposals.filter((p) => p.crm);
  const proposedBy = new Map<string, number>();
  for (const p of ready) proposedBy.set(p.crm, (proposedBy.get(p.crm) ?? 0) + 1);
  const totalPorsi = available.reduce((s, m) => s + m.porsi, 0);

  // Customer baru CSO per bulan order pertama: berapa yang sudah masuk data CRM (dibagikan) dan ke siapa.
  const perMonth = new Map<string, { total: number; assigned: number; byCrm: Map<string, number> }>();
  for (const c of view.customers) {
    if (c.source !== 'cso' || c.firstDate < DISTRIBUTION_START) continue;
    const month = c.firstDate.slice(0, 7);
    let row = perMonth.get(month);
    if (!row) perMonth.set(month, (row = { total: 0, assigned: 0, byCrm: new Map() }));
    row.total++;
    const crm = ds.assignments.get(c.phone)?.crm;
    if (crm) {
      row.assigned++;
      row.byCrm.set(crm, (row.byCrm.get(crm) ?? 0) + 1);
    }
  }
  const months = [...perMonth.keys()].sort().reverse();
  const monthHref = (month: string, crm = '') =>
    `/customers?produk=all&sumber=cso&bulan=${month}${crm ? `&crm=${encodeURIComponent(crm)}` : ''}&sort=lama`;

  const status = (m: (typeof team)[number]) => {
    if (!m.aktif) return { text: 'Berhenti', tone: 'danger' };
    if (m.porsi === 0) return { text: 'Porsi 0', tone: 'warning' };
    if (!isAvailable(m, today)) return { text: `Cuti s.d. ${formatDate(m.liburSampai!)}`, tone: 'warning' };
    if (m.liburSampai && m.liburSampai >= today) return { text: `Cuti mulai ${formatDate(m.liburMulai ?? today)}`, tone: 'info' };
    return { text: 'Menerima', tone: 'success' };
  };

  return (
    <>
      <div className="stats-grid">
        <Kpi
          label="Customer Baru CSO"
          value={formatNumber(assigned.length + pending.length)}
          hint={`Sejak ${formatDate(DISTRIBUTION_START)}, tanpa order retur`}
          icon={Users}
        />
        <Kpi label="Sudah Dibagikan" value={formatNumber(assigned.length)} hint="Ke CRM (otomatis + manual)" icon={Shuffle} tone="emerald" />
        <Kpi
          label="Siap / Menunggu"
          value={`${formatNumber(proposals.length)} / ${formatNumber(pending.length - proposals.length)}`}
          hint={`Siap dibagikan / paket belum diterima & order < ${DISTRIBUTION_WAIT_DAYS} hari`}
          icon={Clock}
          tone="amber"
        />
        <Kpi
          label="Menerima Hari Ini"
          value={formatNumber(available.length)}
          hint={`${team.length} anggota · ${formatNumber(team.filter((m) => m.aktif && !isAvailable(m, today) && m.porsi > 0).length)} cuti / sakit`}
          icon={Send}
          tone="purple"
        />
      </div>

      <div className="mode-bar">
        <div>
          <strong>Mode pembagian</strong>
          <p className="muted-small">
            {mode === 'otomatis'
              ? 'Otomatis: customer yang siap langsung dibagikan setiap data dimuat ulang (±10 menit).'
              : 'Manual: sistem hanya mengusulkan; customer dibagikan saat admin menekan "Bagikan sesuai usulan".'}
          </p>
        </div>
        <div className="tabs">
          {(['otomatis', 'manual'] as const).map((m) => (
            <form key={m} action={setModeAction}>
              <input type="hidden" name="mode" value={m} />
              <button type="submit" className={`btn-ghost${mode === m ? ' active' : ''}`}>
                {m === 'otomatis' ? 'Otomatis' : 'Manual (usulan)'}
              </button>
            </form>
          ))}
        </div>
      </div>

      {available.length === 0 && (
        <div className="note">
          <CalendarOff size={16} />
          <span>Tidak ada anggota tim yang bisa menerima customer hari ini (semua berhenti, cuti, atau porsi 0), jadi pembagian tertunda.</span>
        </div>
      )}

      <Card
        title="Tim CRM & Hasil Pembagian"
        description={`Porsi = bobot jatah harian (×2 menerima dua kali lipat ×1). Aturan = wilayah & produk order pertama yang diterima (diatur lewat Atur). Performa = % customer bagiannya yang sudah repeat order, acuan untuk mengatur porsi.`}
        actions={<AddMemberButton suggestions={csOptions(view)} />}
      >
        {team.length + others.length === 0 ? (
          <Empty>Belum ada tim CRM.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>CRM</th>
                  <th>Status</th>
                  <th className="num">Porsi</th>
                  <th>Aturan</th>
                  <th className="num">Hari ini</th>
                  <th className="num">Bulan ini</th>
                  <th className="num">Total</th>
                  <th>Performa (sudah RO)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {[...team.map((m) => m.nama), ...others].map((nama) => {
                  const member = team.find((m) => m.nama === nama);
                  const s = perCrm.get(nama) ?? { total: 0, month: 0, today: 0, ro: 0 };
                  const st = member ? status(member) : { text: 'Bukan anggota (riwayat)', tone: '' };
                  const roRate = s.total ? s.ro / s.total : 0;
                  return (
                    <tr key={nama} className={member && isAvailable(member, today) ? undefined : 'row-muted'}>
                      <td>
                        <Link className="link strong" href={`/customers?produk=all&crm=${encodeURIComponent(nama)}&sumber=cso&sort=lama`}>
                          {nama}
                        </Link>
                        {member?.catatan && <div className="muted-small">{member.catatan}</div>}
                      </td>
                      <td>
                        <span className={`pill tone-${st.tone}`}>{st.text}</span>
                      </td>
                      <td className="num">{member ? `×${member.porsi}` : '-'}</td>
                      <td className="muted-small">{member ? ruleLabel(member) : '-'}</td>
                      <td className="num">{formatNumber(s.today)}</td>
                      <td className="num">{formatNumber(s.month)}</td>
                      <td className="num">{formatNumber(s.total)}</td>
                      <td>
                        {s.total ? (
                          <div className="cr-cell">
                            <div className="cr-track done">
                              <div style={{ width: `${Math.min(100, roRate * 100)}%` }} />
                            </div>
                            <strong>{formatPercent(roRate, 0)}</strong>
                            <span className="muted-small nowrap">
                              {formatNumber(s.ro)}/{formatNumber(s.total)}
                            </span>
                          </div>
                        ) : (
                          <span className="muted-small">-</span>
                        )}
                      </td>
                      <td className="nowrap">
                        {(member || s.total > 0) && (
                          <div className="inline-form">
                            {member && <MemberSettingsButton member={member} />}
                            {allTotal.get(nama) ? (
                              <MoveCustomersButton from={nama} count={allTotal.get(nama)!} targets={team.map((m) => m.nama).filter((n) => n !== nama)} />
                            ) : null}
                            {member && (
                            <form action={toggleMember}>
                              <input type="hidden" name="nama" value={nama} />
                              <input type="hidden" name="aktif" value={member.aktif ? '1' : '0'} />
                              <button className="link" type="submit">
                                {member.aktif ? 'Hentikan' : 'Aktifkan'}
                              </button>
                            </form>
                            )}
                            {member && (
                            <form action={removeMember}>
                              <input type="hidden" name="nama" value={nama} />
                              <button className="link muted-link" type="submit" title="Customer yang sudah dibagikan tetap tercatat">
                                Hapus dari tim
                              </button>
                            </form>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Customer Baru CSO per Bulan"
        description="Customer baru dari CSO menurut bulan order pertamanya: berapa yang sudah masuk data CRM (dibagikan) dan ke CRM siapa. Klik angka untuk membuka daftarnya di Data Customer."
      >
        {months.length === 0 ? (
          <Empty>Belum ada customer baru CSO.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact crm-result">
              <thead>
                <tr>
                  <th>Bulan order pertama</th>
                  <th className="num">Customer baru CSO</th>
                  <th className="num">Sudah masuk CRM</th>
                  <th>Per CRM</th>
                  <th className="num">Belum dibagikan</th>
                </tr>
              </thead>
              <tbody>
                {months.map((month) => {
                  const row = perMonth.get(month)!;
                  return (
                    <tr key={month}>
                      <td className="nowrap">
                        <strong>{new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`))}</strong>
                      </td>
                      <td className="num">
                        <Link className="link" href={monthHref(month)}>
                          {formatNumber(row.total)}
                        </Link>
                      </td>
                      <td className="num">
                        <strong>{formatNumber(row.assigned)}</strong>
                        <div className="muted-small">{formatPercent(row.total ? row.assigned / row.total : 0, 0)}</div>
                      </td>
                      <td>
                        <div className="proposal-split">
                          {[...row.byCrm.entries()]
                            .sort((a, b) => b[1] - a[1])
                            .map(([crm, n]) => (
                              <Link key={crm} className="pill" href={monthHref(month, crm)}>
                                {crm}: <strong>{formatNumber(n)}</strong>
                              </Link>
                            ))}
                        </div>
                      </td>
                      <td className="num">{row.total - row.assigned ? formatNumber(row.total - row.assigned) : <span className="muted-small">-</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title={`Usulan Pembagian (${formatNumber(ready.length)} customer siap)`}
        description={
          mode === 'otomatis'
            ? 'Akan dibagikan otomatis saat data dimuat ulang berikutnya, atau sekarang lewat tombol.'
            : 'Mode manual: periksa usulan, ubah porsi / cuti bila perlu, lalu tekan tombol untuk membagikan.'
        }
        actions={
          <form action={distributeNow}>
            <button className="btn-primary-gradient nowrap" type="submit" disabled={ready.length === 0}>
              <Shuffle size={15} /> Bagikan sesuai usulan
            </button>
          </form>
        }
      >
        {ready.length === 0 ? (
          <Empty>{proposals.length ? 'Ada customer siap, tapi tidak ada anggota yang bisa menerima hari ini.' : 'Belum ada customer baru yang siap dibagikan.'}</Empty>
        ) : (
          <>
            <div className="proposal-split">
              {available.map((m) => (
                <span key={m.nama} className="pill">
                  {m.nama}: <strong>{formatNumber(proposedBy.get(m.nama) ?? 0)}</strong>
                  <span className="muted-small"> (porsi {formatPercent(totalPorsi ? m.porsi / totalPorsi : 0, 0)})</span>
                </span>
              ))}
            </div>
            <div className="table-wrapper">
              <table className="data-table compact">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Order pertama</th>
                    <th>CSO</th>
                    <th>Produk / wilayah</th>
                    <th>Usulan CRM</th>
                  </tr>
                </thead>
                <tbody>
                  {ready.slice(0, 30).map((p) => (
                    <tr key={p.customer.phone}>
                      <td>
                        <Link className="link strong" href={`/customers/${p.customer.phone}?produk=all`}>
                          {p.customer.name}
                        </Link>
                        <div className="muted-small">{formatPhone(p.customer.phone)}</div>
                      </td>
                      <td className="nowrap">{formatDate(p.customer.firstDate)}</td>
                      <td>{p.cso || '-'}</td>
                      <td className="nowrap">
                        {p.produk} · {p.wilayah === 'HK' ? 'Hong Kong' : 'Indonesia'}
                      </td>
                      <td>
                        <strong>{p.crm}</strong>
                        {p.outsideRule && (
                          <span className="pill tone-warning" title="Tidak ada anggota yang aturannya cocok & menerima hari ini">
                            {' '}
                            di luar aturan
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {ready.length > 30 && <p className="muted-small">+ {formatNumber(ready.length - 30)} customer lain.</p>}
          </>
        )}
      </Card>

      <Card title="Pembagian Terbaru" description="30 customer terakhir yang dibagikan. CRM pemegang bisa diubah dari halaman detail customer.">
        {recent.length === 0 ? (
          <Empty>Belum ada customer yang dibagikan.</Empty>
        ) : (
          <div className="table-wrapper">
            <table className="data-table compact">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Order pertama</th>
                  <th>CSO</th>
                  <th>CRM</th>
                  <th>Cara</th>
                  <th>Dibagikan</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((a) => (
                  <tr key={a.phone}>
                    <td>
                      <Link className="link strong" href={`/customers/${a.phone}?produk=all`}>
                        {view.byPhone.get(a.phone)?.name ?? formatPhone(a.phone)}
                      </Link>
                      <div className="muted-small">{formatPhone(a.phone)}</div>
                    </td>
                    <td className="nowrap">{a.firstDate ? formatDate(a.firstDate) : '-'}</td>
                    <td>{a.cso || '-'}</td>
                    <td>
                      <strong>{a.crm}</strong>
                    </td>
                    <td>
                      <span className={`pill ${a.method === 'manual' ? 'tone-info' : ''}`}>
                        {a.method === 'manual' ? `Manual${a.by ? ` (${a.by})` : ''}` : 'Otomatis'}
                      </span>
                    </td>
                    <td className="nowrap">{formatDate(a.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
