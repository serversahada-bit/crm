// Data Final: rekap mingguan / bulanan Tim CRM untuk CEO, otomatis dari data order (sama dengan Pertumbuhan Tim, Omset & Promo,
// Customer Retur, Jadwal Blasting, Kampanye). Halaman pratinjau dan file Word memakai blok yang sama, jadi isinya selalu sama.
import type { RowDataPacket } from 'mysql2';
import { listRange as listBlasts } from './blasting';
import { deliveryRate, sumBlast } from './blastingForm';
import { Capaian, capaianPerCs, csKey, emptyCapaian } from './capaian';
import { DayTotals, emptyTotals, loadCrmOrders, splitByProduct, sumTotals, totalsBy } from './crmOrders';
import { Dataset, getView } from './dataset';
import { nowWib, pool } from './db';
import type { DocBlock } from './docx';
import { campaignProgress, campaignStatus, listCampaigns, loadMembers } from './kampanye';
import { REPORT_PRODUCTS, reportProductLabel, reportProductOf } from './laporanOtomatis';
import { PRODUCT_FILTERS } from './normalize';
import { listTeam } from './pembagian';
import { growthReport } from './pertumbuhanOtomatis';
import { SEGMENT_BY_ID } from './rfm';
import { formatDate, formatNumber, formatPercent, formatRupiah } from '@/utils/formatters';

export type FinalKind = 'mingguan' | 'bulanan' | 'rentang';

export interface FinalPeriod {
  kind: FinalKind;
  key: string; // kunci catatan, mis. "M2026-12-14" (Senin), "B2026-12", atau "R2026-12-01_2026-12-19"
  from: string;
  to: string; // akhir data: akhir periode, atau hari ini bila periode berjalan
  fullTo: string; // akhir periode penuh
  prevFrom: string;
  prevTo: string; // pembanding sepanjang hari yang sama dengan periode ini
  label: string;
  prevLabel: string;
  partial: boolean; // periode masih berjalan
}

const DAY_MS = 86_400_000;
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
const minDate = (a: string, b: string) => (a < b ? a : b);
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const monthLabel = (month: string) => `${MONTHS[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`;

/** Nomor minggu ISO (Senin-Minggu). */
function isoWeek(monday: string): number {
  const thursday = new Date(Date.parse(`${addDays(monday, 3)}T00:00:00Z`));
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - jan1) / DAY_MS / 7) + 1;
}

/** Minggu Senin-Minggu yang memuat `anchor`; pembanding = minggu sebelumnya sepanjang hari yang sama. */
export function weekPeriod(anchor: string, today: string): FinalPeriod {
  const dow = (new Date(`${anchor}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = addDays(anchor, -dow);
  const fullTo = addDays(from, 6);
  const to = from > today ? fullTo : minDate(fullTo, today);
  const prevFrom = addDays(from, -7);
  const prevTo = addDays(prevFrom, daysBetween(from, to));
  const range = (a: string, b: string) => `${formatDate(a)} - ${formatDate(b)}`;
  return {
    kind: 'mingguan',
    key: `M${from}`,
    from,
    to,
    fullTo,
    prevFrom,
    prevTo,
    label: `Minggu ke-${isoWeek(from)} · ${range(from, fullTo)}`,
    prevLabel: range(prevFrom, prevTo),
    partial: to < fullTo,
  };
}

/** Satu bulan; pembanding = bulan sebelumnya sampai tanggal yang sama (bila bulan masih berjalan). */
export function monthPeriod(month: string, today: string): FinalPeriod {
  const [y, m] = month.split('-').map(Number);
  const from = `${month}-01`;
  const fullTo = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const to = from > today ? fullTo : minDate(fullTo, today);
  const prevMonth = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const prevFrom = `${prevMonth}-01`;
  const prevEnd = new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  const prevTo = minDate(prevEnd, addDays(prevFrom, daysBetween(from, to)));
  const partial = to < fullTo;
  return {
    kind: 'bulanan',
    key: `B${month}`,
    from,
    to,
    fullTo,
    prevFrom,
    prevTo,
    label: monthLabel(month) + (partial ? ` (s.d. ${formatDate(to)})` : ''),
    prevLabel: `${monthLabel(prevMonth)}${prevTo < prevEnd ? ` s.d. ${formatDate(prevTo)}` : ''}`,
    partial,
  };
}

/** Rentang bebas; pembanding = rentang sepanjang yang sama tepat sebelumnya. */
export function rangePeriod(dari: string, sampai: string, today: string): FinalPeriod {
  const [from, fullTo] = dari <= sampai ? [dari, sampai] : [sampai, dari];
  const to = from > today ? fullTo : minDate(fullTo, today);
  const len = daysBetween(from, to);
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -len);
  const range = (a: string, b: string) => (a === b ? formatDate(a) : `${formatDate(a)} - ${formatDate(b)}`);
  return {
    kind: 'rentang',
    key: `R${from}_${fullTo}`,
    from,
    to,
    fullTo,
    prevFrom,
    prevTo,
    label: range(from, fullTo) + (to < fullTo ? ` (s.d. ${formatDate(to)})` : ''),
    prevLabel: range(prevFrom, prevTo),
    partial: to < fullTo,
  };
}

// ---------------- data laporan ----------------

export interface FinalCsRow {
  cs: string;
  now: Capaian;
  prev: Capaian;
  targetBox: number | null; // hanya laporan bulanan
  targetAlamat: number | null;
}

export interface FinalCampaign {
  nama: string;
  segmen: string;
  produk: string;
  periode: string;
  status: string;
  closing: number;
  needed: number;
  target: number;
  cr: number;
  targetCr: number;
}

export interface FinalReport {
  period: FinalPeriod;
  dataPer: string; // tanggal order terakhir di data
  now: Capaian;
  prev: Capaian;
  team: { targetBox: number | null; targetAlamat: number | null; boxForTarget: number }; // target tim (bulanan), % capaian sama dengan Pertumbuhan Tim
  perCs: FinalCsRow[];
  perProduct: { code: string; t: DayTotals }[];
  biaya: DayTotals;
  retur: { count: number; nilai: number };
  blast: { blast: number; jumlah: number; terblast: number; rate: number | null };
  campaigns: FinalCampaign[];
}

function addCap(into: Capaian, c: Capaian) {
  for (const k of Object.keys(into) as (keyof Capaian)[]) into[k] += c[k];
}

export async function finalReport(ds: Dataset, period: FinalPeriod): Promise<FinalReport> {
  const crmOnly = (o: { channel: string }) => o.channel.startsWith('CRM');
  const [team, orders, blasts, campaigns] = await Promise.all([
    listTeam(),
    loadCrmOrders(ds, period.from, period.to),
    listBlasts(period.from, period.to),
    listCampaigns(),
  ]);
  const capNow = capaianPerCs(ds, period.from, period.to, () => '', crmOnly).filter((r) => r.tim === 'CRM');
  const capPrev = capaianPerCs(ds, period.prevFrom, period.prevTo, () => '', crmOnly).filter((r) => r.tim === 'CRM');

  // Per anggota Tim CRM (variasi penulisan nama digabung, sama dengan Pertumbuhan Tim); CS lain digabung "Lainnya".
  const members = team.filter((m) => m.aktif).map((m) => ({ cs: m.nama, key: csKey(m.nama) }));
  const keys = new Set(members.map((m) => m.key));
  const sumFor = (list: typeof capNow, pick: (key: string) => boolean) => {
    const c = emptyCapaian();
    for (const r of list) if (pick(csKey(r.cs))) addCap(c, r.total);
    return c;
  };
  let targets = new Map<string, { box: number | null; alamat: number | null }>();
  let teamTarget = { targetBox: null as number | null, targetAlamat: null as number | null, boxForTarget: 0 };
  if (period.kind === 'bulanan') {
    const m = +period.from.slice(5, 7) - 1;
    const g = await growthReport(ds, +period.from.slice(0, 4));
    targets = new Map(g.rows.map((row) => [row.key, { box: row.months[m].targetBox, alamat: row.months[m].targetAlamat }]));
    teamTarget = { targetBox: g.team[m].targetBox, targetAlamat: g.team[m].targetAlamat, boxForTarget: g.team[m].boxForTarget ?? g.team[m].qty };
  }
  const perCs: FinalCsRow[] = members.map((mb) => ({
    cs: mb.cs,
    now: sumFor(capNow, (k) => k === mb.key),
    prev: sumFor(capPrev, (k) => k === mb.key),
    targetBox: targets.get(mb.key)?.box ?? null,
    targetAlamat: targets.get(mb.key)?.alamat ?? null,
  }));
  const others = { now: sumFor(capNow, (k) => !keys.has(k)), prev: sumFor(capPrev, (k) => !keys.has(k)) };
  if (others.now.closing || others.prev.closing) perCs.push({ cs: 'Lainnya (di luar Tim CRM)', ...others, targetBox: null, targetAlamat: null });
  perCs.sort((a, b) => b.now.qty - a.now.qty);

  // Order bundling beda produk dipecah: omset & box ke produknya masing-masing, order & closing di produk utama.
  const byProduct = totalsBy(splitByProduct(orders), (o) => reportProductOf(o.product));
  const returs = ds.returns.filter((r) => r.channel.startsWith('CRM') && r.date >= period.from && r.date <= period.to);
  const bt = sumBlast(blasts);

  const overlapping = campaigns.filter((c) => c.mulai <= period.to && (!c.selesai || c.selesai >= period.from));
  const campaignRows: FinalCampaign[] = [];
  for (const c of overlapping) {
    await getView(c.produk); // pastikan data produk kampanye sudah dihitung
    const p = campaignProgress(ds, c, await loadMembers(c.id));
    campaignRows.push({
      nama: c.nama,
      segmen: SEGMENT_BY_ID[c.segment]?.label ?? c.segment,
      produk: PRODUCT_FILTERS.find((x) => x.value === c.produk)?.label ?? c.produk,
      periode: `${formatDate(c.mulai)} - ${c.selesai ? formatDate(c.selesai) : 'sekarang'}`,
      status: campaignStatus(ds, c),
      closing: p.closing,
      needed: p.needed,
      target: p.target,
      cr: p.cr,
      targetCr: c.targetCr,
    });
  }

  return {
    period,
    dataPer: ds.refDate,
    now: sumFor(capNow, () => true),
    prev: sumFor(capPrev, () => true),
    team: teamTarget,
    perCs,
    perProduct: REPORT_PRODUCTS.map((r) => ({ code: r.code, t: byProduct.get(r.code) ?? emptyTotals() })).filter((r) => r.t.orders || r.t.omset),
    biaya: sumTotals([...byProduct.values()]),
    retur: { count: returs.length, nilai: returs.reduce((s, r) => s + r.total, 0) },
    blast: { ...bt, rate: deliveryRate(bt) },
    campaigns: campaignRows,
  };
}

// ---------------- isi dokumen ----------------

const n = (v: number) => formatNumber(v);
const rp = (v: number) => formatRupiah(v);
const upsell = (c: { qty: number; closing: number }) => (c.closing ? c.qty / c.closing : null);
const ratioText = (v: number | null, digits = 2) => (v === null ? '-' : formatNumber(v, digits));
const pctOf = (part: number, whole: number) => (whole > 0 ? formatPercent(part / whole, 1) : '-');
/** Pertumbuhan dibanding periode lalu, mis. "+12,5%". */
export function growthText(now: number, prev: number): string {
  if (!prev) return now ? 'baru' : '-';
  const g = (now - prev) / prev;
  return `${g > 0 ? '+' : ''}${formatPercent(g, 1)}`;
}

/** Poin penting otomatis di bagian atas laporan. */
function highlights(r: FinalReport): string[] {
  const out: string[] = [];
  const kata = (now: number, prev: number) => (now >= prev ? 'naik' : 'turun');
  out.push(
    `Omset CRM ${rp(r.now.omset)}, ${kata(r.now.omset, r.prev.omset)} ${growthText(r.now.omset, r.prev.omset)} dibanding ${r.period.prevLabel} (${rp(r.prev.omset)}).`,
  );
  out.push(
    `${n(r.now.closing)} alamat closing dengan ${n(r.now.qty)} box (up sell ${ratioText(upsell(r.now))}); ${n(r.now.baru)} customer baru, ${n(r.now.ro1 + r.now.ro2)} repeat order.`,
  );
  if (r.period.kind === 'bulanan' && r.team.targetBox) out.push(`Capaian box ${pctOf(r.team.boxForTarget, r.team.targetBox)} dari target tim ${n(r.team.targetBox)} box.`);
  const top = r.perCs.find((c) => !c.cs.startsWith('Lainnya') && c.now.qty > 0);
  if (top) out.push(`CRM dengan box terbanyak: ${top.cs} (${n(top.now.qty)} box, ${n(top.now.closing)} alamat).`);
  const topProduct = [...r.perProduct].sort((a, b) => b.t.omset - a.t.omset)[0];
  if (topProduct) out.push(`Produk terbesar: ${reportProductLabel(topProduct.code)} (${pctOf(topProduct.t.omset, r.biaya.omset)} omset).`);
  if (r.retur.count) out.push(`${n(r.retur.count)} order retur / gagal kirim (${rp(r.retur.nilai)}), ${pctOf(r.retur.count, r.retur.count + r.biaya.orders)} dari order CRM.`);
  return out;
}

/** Isi laporan (tanpa judul & catatan), dipakai halaman pratinjau dan file Word. */
export function finalBlocks(r: FinalReport): DocBlock[] {
  const p = r.period;
  const monthly = p.kind === 'bulanan';
  const blocks: DocBlock[] = [{ kind: 'heading', text: 'Poin Penting' }, { kind: 'bullets', items: highlights(r) }];

  blocks.push({ kind: 'heading', text: '1. Ringkasan Tim CRM' });
  const row = (label: string, now: number, prev: number, fmt: (v: number) => string = n) => [label, fmt(now), fmt(prev), growthText(now, prev)];
  const summary: string[][] = [
    row('Omset', r.now.omset, r.prev.omset, rp),
    row('Closing (alamat)', r.now.closing, r.prev.closing),
    row('Box', r.now.qty, r.prev.qty),
    ['Up sell (box ÷ alamat)', ratioText(upsell(r.now)), ratioText(upsell(r.prev)), ''],
    row('Customer baru', r.now.baru, r.prev.baru),
    row('Repeat order ke-2 (RO 1)', r.now.ro1, r.prev.ro1),
    row('Repeat order ke-3+ (RO 2+)', r.now.ro2, r.prev.ro2),
  ];
  blocks.push({
    kind: 'table',
    header: ['Indikator', p.kind === 'mingguan' ? 'Minggu ini' : p.kind === 'bulanan' ? 'Bulan ini' : 'Periode ini', p.prevLabel, 'Pertumbuhan'],
    rows: summary,
    align: ['left', 'right', 'right', 'right'],
    widths: [34, 22, 26, 18],
  });
  if (monthly) {
    blocks.push({
      kind: 'para',
      text:
        r.team.targetBox || r.team.targetAlamat
          ? `Target tim: ${r.team.targetBox ? `${n(r.team.targetBox)} box (tercapai ${pctOf(r.team.boxForTarget, r.team.targetBox)})` : 'box belum diisi'}, ${r.team.targetAlamat ? `${n(r.team.targetAlamat)} alamat (tercapai ${pctOf(r.now.closing, r.team.targetAlamat)})` : 'alamat belum diisi'}.`
          : 'Target tim bulan ini belum diisi (menu Pertumbuhan Tim > Isi Target).',
      muted: true,
    });
  }

  blocks.push({ kind: 'heading', text: '2. Capaian per CRM' });
  const csHeader = ['CRM', 'Alamat', 'Box', 'Omset', 'Up sell', 'Pertumbuhan box'];
  const csWidths = [24, 11, 11, 21, 11, 22];
  const csRows = r.perCs.map((c) => [c.cs, n(c.now.closing), n(c.now.qty), rp(c.now.omset), ratioText(upsell(c.now)), growthText(c.now.qty, c.prev.qty)]);
  const totalRow = ['Total', n(r.now.closing), n(r.now.qty), rp(r.now.omset), ratioText(upsell(r.now)), growthText(r.now.qty, r.prev.qty)];
  if (monthly) {
    blocks.push({
      kind: 'table',
      header: ['CRM', 'Alamat', 'Box', 'Omset', 'Target box', '% Capaian', 'Pertumbuhan box'],
      rows: [
        ...r.perCs.map((c) => [c.cs, n(c.now.closing), n(c.now.qty), rp(c.now.omset), c.targetBox ? n(c.targetBox) : '-', c.targetBox ? pctOf(c.now.qty, c.targetBox) : '-', growthText(c.now.qty, c.prev.qty)]),
        ['Total', n(r.now.closing), n(r.now.qty), rp(r.now.omset), r.team.targetBox ? n(r.team.targetBox) : '-', r.team.targetBox ? pctOf(r.team.boxForTarget, r.team.targetBox) : '-', growthText(r.now.qty, r.prev.qty)],
      ],
      align: ['left', 'right', 'right', 'right', 'right', 'right', 'right'],
      widths: [22, 10, 10, 19, 12, 12, 15],
      total: true,
    });
  } else {
    blocks.push({ kind: 'table', header: csHeader, rows: [...csRows, totalRow], align: ['left', 'right', 'right', 'right', 'right', 'right'], widths: csWidths, total: true });
  }

  blocks.push({ kind: 'heading', text: '3. Penjualan per Produk' });
  blocks.push(
    r.perProduct.length
      ? {
          kind: 'table',
          header: ['Produk', 'Alamat', 'Box', 'Omset', '% Omset'],
          rows: [
            ...r.perProduct.map((x) => [reportProductLabel(x.code), n(x.t.closing), n(x.t.qty), rp(x.t.omset), pctOf(x.t.omset, r.biaya.omset)]),
            ['Total', n(r.biaya.closing), n(r.biaya.qty), rp(r.biaya.omset), '100%'],
          ],
          align: ['left', 'right', 'right', 'right', 'right'],
          widths: [32, 14, 14, 24, 16],
          total: true,
        }
      : { kind: 'para', text: 'Belum ada order CRM pada periode ini.', muted: true },
  );

  blocks.push({ kind: 'heading', text: '4. Biaya Promo & Pengiriman' });
  const b = r.biaya;
  blocks.push({
    kind: 'table',
    header: ['Komponen', 'Nilai', '% dari Omset'],
    rows: [
      ['Ongkir', rp(b.ongkir), pctOf(b.ongkir, b.omset)],
      ['Biaya penanganan COD', rp(b.fee), pctOf(b.fee, b.omset)],
      ['Voucher ongkir (ditanggung perusahaan)', rp(b.diskon), pctOf(b.diskon, b.omset)],
      ['Cashback', `${rp(b.cashback)} (${n(b.cashbackOrders)} order)`, pctOf(b.cashback, b.omset)],
      ['Free produk', `${n(b.freeProduk)} pcs`, ''],
      ['Hadiah / merchandise', `${n(b.hadiah)} pcs`, ''],
    ],
    align: ['left', 'right', 'right'],
    widths: [46, 32, 22],
  });

  blocks.push({ kind: 'heading', text: '5. Retur & Gagal Kirim' });
  blocks.push({
    kind: 'para',
    text: r.retur.count
      ? `${n(r.retur.count)} order CRM retur / gagal kirim senilai ${rp(r.retur.nilai)} (${pctOf(r.retur.count, r.retur.count + b.orders)} dari order CRM). Order ini tidak dihitung sebagai omset.`
      : 'Tidak ada order CRM yang retur / gagal kirim pada periode ini.',
  });

  blocks.push({ kind: 'heading', text: '6. Aktivitas Blasting' });
  blocks.push({
    kind: 'para',
    text: r.blast.blast
      ? `${n(r.blast.blast)} kegiatan blasting, ${n(r.blast.terblast)} dari ${n(r.blast.jumlah)} data ter-blast (${r.blast.rate === null ? '-' : formatPercent(r.blast.rate, 1)} terkirim).`
      : 'Belum ada catatan blasting pada periode ini (menu Jadwal Blasting).',
  });

  blocks.push({ kind: 'heading', text: '7. Kampanye Treatment' });
  blocks.push(
    r.campaigns.length
      ? {
          kind: 'table',
          header: ['Kampanye', 'Segmen', 'Periode', 'Status', 'Closing / perlu', 'CR (target)'],
          rows: r.campaigns.map((c) => [`${c.nama}\n${c.produk}`, c.segmen, c.periode, c.status, `${n(c.closing)} / ${n(c.needed)}`, `${formatPercent(c.cr, 2)} (${formatNumber(c.targetCr, 2)}%)`]),
          align: ['left', 'left', 'left', 'left', 'right', 'right'],
          widths: [24, 15, 21, 12, 14, 14],
        }
      : { kind: 'para', text: 'Tidak ada kampanye treatment yang berjalan pada periode ini.', muted: true },
  );

  blocks.push({
    kind: 'para',
    text:
      `Sumber: data order CRM (data_transaksi) per ${formatDate(r.dataPer)}, tanpa order batal, retur / gagal kirim, marketplace, dan non-customer. ` +
      `Pembanding: ${p.prevLabel}${p.partial ? ' (sepanjang hari yang sama, karena periode ini masih berjalan)' : ''}.`,
    muted: true,
  });
  return blocks;
}

/** Dokumen lengkap untuk Word: judul, periode, catatan / evaluasi, lalu isi laporan. */
export function documentBlocks(r: FinalReport, note: string, by: string): DocBlock[] {
  const p = r.period;
  const blocks: DocBlock[] = [
    { kind: 'title', text: `Laporan ${p.kind === 'mingguan' ? 'Mingguan' : p.kind === 'bulanan' ? 'Bulanan' : 'Periode'} Tim CRM` },
    { kind: 'subtitle', text: `${p.label}\nDisusun ${by ? `oleh ${by} ` : ''}· ${formatDate(nowWib().slice(0, 10))} · data per ${formatDate(r.dataPer)}` },
  ];
  const content = finalBlocks(r);
  // Catatan / evaluasi tim diletakkan setelah poin penting supaya langsung terbaca.
  blocks.push(...content.slice(0, 2));
  if (note.trim()) blocks.push({ kind: 'heading', text: 'Catatan & Evaluasi' }, { kind: 'para', text: note.trim() });
  blocks.push(...content.slice(2));
  return blocks;
}

// ---------------- catatan per periode ----------------

const NOTE_TABLE = 'crm_data_final';
const ready = globalThis as unknown as { crmDataFinalTable?: Promise<void> };

function ensureTable(): Promise<void> {
  ready.crmDataFinalTable ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS ${NOTE_TABLE} (
         kunci VARCHAR(30) PRIMARY KEY COMMENT 'M<senin> = mingguan, B<YYYY-MM> = bulanan, R<dari>_<sampai> = rentang',
         catatan TEXT NOT NULL,
         diubah_oleh VARCHAR(50) NULL,
         diubah_pada DATETIME NULL
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci`,
    )
    .then(() => undefined)
    .catch((err) => {
      ready.crmDataFinalTable = undefined;
      throw err;
    });
  return ready.crmDataFinalTable;
}

export async function getFinalNote(key: string): Promise<{ text: string; by: string; at: string }> {
  await ensureTable();
  const [rows] = await pool.query<RowDataPacket[]>(`SELECT catatan, diubah_oleh, diubah_pada FROM ${NOTE_TABLE} WHERE kunci = ?`, [key]);
  const r = rows[0];
  return { text: r?.catatan ?? '', by: r?.diubah_oleh ?? '', at: r?.diubah_pada ? String(r.diubah_pada) : '' };
}

export async function saveFinalNote(key: string, text: string, by: string): Promise<void> {
  await ensureTable();
  await pool.query(
    `INSERT INTO ${NOTE_TABLE} (kunci, catatan, diubah_oleh, diubah_pada) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE catatan = VALUES(catatan), diubah_oleh = VALUES(diubah_oleh), diubah_pada = VALUES(diubah_pada)`,
    [key, text, by, nowWib()],
  );
}
