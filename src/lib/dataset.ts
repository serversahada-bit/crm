import { connection } from 'next/server';
import type { RowDataPacket } from 'mysql2';
import { requireUser } from './auth';
import { sourcePool } from './db';
import { ASSUME_GAMAMILK_BEFORE, CACHE_TTL_MS, NON_CUSTOMER_CS, NON_CUSTOMER_CS_PREFIX, RECENT_BUY_DAYS, START_DATE, STATUS_RULES } from './config';
import {
  BUNDLE_COLUMNS_SQL,
  classifyChannel,
  classifyProduct,
  cleanText,
  CustomerSource,
  DEFAULT_PRODUCT_FILTER,
  isCancelled,
  isMarketplace,
  normalizePhone,
  parseQty,
  parseRupiah,
  PRODUCT_FILTERS,
  ProductCode,
  ProductPart,
  sourceOfChannel,
  splitBundle,
  titleCase,
} from './normalize';
import { Assignment, distributeNewCustomers, loadAssignments } from './pembagian';
import { loadFailedDeliveries, ReturInfo, ReturKind } from './retur';
import { quintileBreaks, scoreByBreaks, scoreFrequency, scoreRecency, segmentOf, SegmentId } from './rfm';

export interface Order {
  id: string;
  date: string; // YYYY-MM-DD
  day: number; // hari sejak 1970-01-01
  month: number; // tahun*12 + bulan(0-11)
  phone: string;
  name: string;
  kota: string;
  provinsi: string;
  product: ProductCode; // produk utama (bundling: produk dengan omset terbesar)
  parts: ProductPart[] | null; // rincian per produk bila order bundling beda produk (mis. Gamamilk + Gamamilk Plus)
  qty: number;
  total: number;
  cs: string;
  channel: string;
}

/** Order yang paketnya retur / gagal kirim menurut tabel tracking. Tidak dihitung sebagai pembelian. */
export interface ReturOrder {
  id: string;
  date: string;
  day: number;
  month: number;
  phone: string;
  name: string;
  kota: string;
  product: ProductCode;
  total: number;
  cs: string;
  channel: string;
  kind: ReturKind;
  reason: string;
}

export interface MonthTotals {
  month: number;
  orders: number; // semua order valid (termasuk no. HP disamarkan)
  omzet: number;
  cancelled: number;
  retur: number;
}

export type CustomerStatus = 'Aktif' | 'Pasif' | 'Churn';

export interface Customer {
  phone: string;
  name: string;
  kota: string;
  provinsi: string;
  crm: string; // CRM hasil pembagian, atau kolom crm di data_customer
  firstDate: string;
  lastDate: string;
  /** Order terakhir dari semua produk & semua tahun (bisa lebih baru dari lastDate di view per produk / per tahun). */
  lastAnyDate: string;
  /**
   * Sudah beli lagi (produk lain / tahun berikutnya) dalam RECENT_BUY_DAYS hari terakhir, setelah order terakhir di view ini.
   * Tidak ikut daftar segmen RFM & kampanye supaya tidak di-blast.
   */
  boughtRecently: boolean;
  firstMonth: number;
  orders: number;
  ro: number; // jumlah repeat order = orders - 1
  qty: number;
  spend: number;
  products: ProductCode[];
  lastProduct: ProductCode;
  lastCs: string;
  firstChannel: string;
  source: CustomerSource;
  returs: number; // jumlah order retur / gagal kirim (semua produk)
  avgInterval: number | null; // rata-rata hari antar order
  recency: number; // hari sejak order terakhir
  lifetime: number; // hari dari order pertama ke terakhir
  r: number;
  f: number;
  m: number;
  segment: SegmentId;
  status: CustomerStatus;
}

interface Profile {
  name: string;
  kota: string;
  provinsi: string;
  crm: string;
}

export interface CustomerView {
  filter: string;
  year: number | null; // RFM per tahun: hanya order tahun tsb, dinilai per akhir tahun
  range: { dari: string; sampai: string } | null; // periode view (tahun atau rentang tanggal); null = semua data
  orders: Order[]; // order milik produk (dan tahun) yang difilter, urut tanggal
  customers: Customer[];
  byPhone: Map<string, Customer>;
  cache: Map<string, unknown>; // hasil hitungan halaman, berlaku sampai data dimuat ulang (lihat memo)
}

export interface Dataset {
  loadedAt: Date;
  lastUpload: string | null; // waktu upload data terakhir (YYYY-MM-DD HH:MM:SS), lihat lastUploadAt
  refDate: string; // tanggal order terakhir di data, dipakai sebagai "hari ini" analisa
  refDay: number;
  orders: Order[]; // order valid dengan no. HP yang bisa diidentifikasi
  monthly: MonthTotals[];
  totals: { rows: number; valid: number; cancelled: number; retur: number; nonCustomer: number; marketplace: number; masked: number; omzet: number };
  returns: ReturOrder[]; // order retur / gagal kirim dengan no. HP teridentifikasi, urut tanggal
  returnsByPhone: Map<string, ReturOrder[]>;
  failedDeliveries: Map<string, ReturInfo>; // resi retur / gagal kirim dari tabel tracking
  failedRows: { id: number; time: string }[]; // baris data_transaksi yang resinya retur, time_stamp terbaru dulu
  rowIdsByPhone: Map<string, number[]>; // id baris data_transaksi per no. HP (semua status), untuk pencarian cepat
  profiles: Map<string, Profile>;
  assignments: Map<string, Assignment>; // pembagian customer ke CRM, per no. HP
  views: Map<string, CustomerView>;
  ordersByPhone: Map<string, Order[]>;
}

const DAY_MS = 86_400_000;

export function toDay(date: string): number {
  return Math.floor(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS);
}

export function monthIndex(date: string): number {
  return +date.slice(0, 4) * 12 + (+date.slice(5, 7) - 1);
}

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export function monthLabel(month: number): string {
  return `${MONTHS_ID[month % 12]} ${Math.floor(month / 12)}`;
}

function productOf(row: RowDataPacket, date: string, parts: ProductPart[] | null = null): ProductCode {
  if (parts) return parts[0].product;
  const product = classifyProduct(row as { barang_1: string; barang: string; isi: string; ket: string });
  return product === 'LAIN' && date < ASSUME_GAMAMILK_BEFORE ? 'GM' : product;
}

/** Kolom cs; jika kosong, ambil dari awal keterangan ("J.Fitria.DHANI..." / "Wahyu.CRM..."). */
function csOf(row: RowDataPacket): string {
  const cs = cleanText(row.cs) || (cleanText(row.ket).replace(/^[JM]\./, '').split('.')[0] ?? '');
  return /^[a-z]/i.test(cs) ? titleCase(cs) : '-';
}

/** Order endorse / giveaway / internal, dikenali dari nama CS-nya (lihat NON_CUSTOMER_CS di config). */
function isNonCustomerCs(cs: string): boolean {
  const lower = cs.toLowerCase();
  return (
    NON_CUSTOMER_CS_PREFIX.some((p) => lower.startsWith(p)) || lower.split(/[^a-z]+/).some((w) => NON_CUSTOMER_CS.includes(w))
  );
}

/** time_stamp, atau tanggal_proses bila time_stamp kosong / tanggal nol. Hasil YYYY-MM-DD atau ''. */
function orderDate(timeStamp: unknown, tanggalProses: unknown): string {
  const valid = (v: unknown) => (typeof v === 'string' && !v.startsWith('0000') ? v.slice(0, 10) : '');
  return valid(timeStamp) || valid(tanggalProses);
}

/** Jalankan query dan proses hasilnya baris per baris, tanpa menampung ratusan ribu baris sekaligus di memori. */
function streamRows(sql: string, params: unknown[], onRow: (row: RowDataPacket) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    let count = 0;
    // sourcePool.pool = pool inti mysql2 (API callback) yang mendukung .stream(); koneksi diambil & dikembalikan otomatis.
    const stream = sourcePool.pool.query(sql, params).stream({ highWaterMark: 5000 });
    stream.on('data', (row: RowDataPacket) => {
      try {
        onRow(row);
        count++;
      } catch (err) {
        stream.destroy();
        reject(err);
      }
    });
    stream.on('end', () => resolve(count));
    stream.on('error', reject);
  });
}

/** Waktu upload / sinkronisasi data terakhir dari file_upload_sheet & waktu_cron. null bila tidak tercatat. */
async function lastUploadAt(): Promise<string | null> {
  try {
    const [[row]] = await sourcePool.query<RowDataPacket[]>(
      `SELECT GREATEST(COALESCE((SELECT MAX(tgl_upload) FROM file_upload_sheet), '1970-01-01 00:00:00'),
                       COALESCE((SELECT MAX(TIMESTAMP(tgl_cron, jam_cron)) FROM waktu_cron), '1970-01-01 00:00:00')) AS t`,
    );
    const t = String(row?.t ?? '');
    return t && !t.startsWith('1970') ? t.slice(0, 19) : null;
  } catch (err) {
    console.error('[crm] Gagal membaca waktu upload terakhir:', err);
    return null;
  }
}

function groupByPhone<T extends { phone: string }>(rows: T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.phone);
    if (list) list.push(row);
    else grouped.set(row.phone, [row]);
  }
  return grouped;
}

async function loadFromDb(): Promise<Dataset> {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); // hari ini WIB

  // String yang sering berulang (kota, CS, channel) di-intern agar hemat memori.
  const interned = new Map<string, string>();
  const intern = (s: string) => {
    const hit = interned.get(s);
    if (hit !== undefined) return hit;
    interned.set(s, s);
    return s;
  };

  const failedByResi = await loadFailedDeliveries();
  const orders: Order[] = [];
  const returns: ReturOrder[] = [];
  const monthly = new Map<number, MonthTotals>();
  const totals = { rows: 0, valid: 0, cancelled: 0, retur: 0, nonCustomer: 0, marketplace: 0, masked: 0, omzet: 0 };

  const rowIdsByPhone = new Map<string, number[]>();
  const failedRows: Dataset['failedRows'] = [];

  const handleRow = (row: RowDataPacket) => {
    const channel = intern(classifyChannel(row.ket, row.tipe_pembayaran, row.adv, row.ro));
    // Order marketplace (Shopee, TikTok, Lazada, Tokopedia) & data MP yang di-follow up CS bukan data CRM: tidak dihitung sama sekali.
    if (isMarketplace(channel)) {
      totals.marketplace++;
      return;
    }
    if (row.resi && failedByResi.has(row.resi)) failedRows.push({ id: row.id, time: String(row.time_stamp ?? '') });
    const phone = normalizePhone(row.contack);
    if (phone) {
      const ids = rowIdsByPhone.get(phone);
      if (ids) ids.push(row.id);
      else rowIdsByPhone.set(phone, [row.id]);
    }
    const rawDate = orderDate(row.time_stamp, row.tanggal_proses);
    if (rawDate < START_DATE || rawDate > today) return;
    const date = intern(rawDate); // ±1.400 tanggal unik untuk ratusan ribu order
    const cs = intern(csOf(row));
    if (isNonCustomerCs(cs)) {
      totals.nonCustomer++;
      return;
    }
    const month = monthIndex(date);
    let m = monthly.get(month);
    if (!m) monthly.set(month, (m = { month, orders: 0, omzet: 0, cancelled: 0, retur: 0 }));

    if (isCancelled(row.status)) {
      totals.cancelled++;
      m.cancelled++;
      return;
    }
    const total = parseRupiah(row.total_harga);
    const qty = parseQty(row.jumlah ?? row.jumlah_1);
    const parts = splitBundle(row, total, qty);
    const failed = row.resi ? failedByResi.get(row.resi) : undefined;
    if (failed) {
      totals.retur++;
      m.retur++;
      if (phone) {
        returns.push({
          id: row.kode_booking,
          date,
          day: toDay(date),
          month,
          phone,
          name: cleanText(row.first_name),
          kota: intern(cleanText(row.kota)),
          product: productOf(row, date, parts),
          total,
          cs,
          channel,
          kind: failed.kind,
          reason: intern(failed.reason),
        });
      }
      return;
    }
    totals.valid++;
    totals.omzet += total;
    m.orders++;
    m.omzet += total;

    if (!phone) {
      totals.masked++;
      return;
    }
    orders.push({
      id: row.kode_booking,
      date,
      day: toDay(date),
      month,
      phone,
      name: cleanText(row.first_name),
      kota: intern(cleanText(row.kota)),
      provinsi: intern(cleanText(row.provinsi)),
      product: productOf(row, date, parts),
      parts,
      qty,
      total,
      cs,
      channel,
    });
  };

  totals.rows = await streamRows(
    // Tanggal dipilih di JS, bukan dengan literal '0000-00-00' di SQL: MySQL 8 (mode NO_ZERO_DATE) menolak literal itu.
    `SELECT id, kode_booking, resi, time_stamp, tanggal_proses,
            contack, first_name, kota, provinsi, barang, barang_1, LEFT(isi_paket, 40) AS isi,
            total_harga, jumlah, jumlah_1, ${BUNDLE_COLUMNS_SQL}, cs, adv, ro, LEFT(keterangan, 60) AS ket, tipe_pembayaran,
            LEFT(status, 60) AS status
       FROM data_transaksi
      WHERE time_stamp >= ? OR tanggal_proses >= ?`,
    [START_DATE, START_DATE],
    handleRow,
  );
  orders.sort((a, b) => a.day - b.day);
  returns.sort((a, b) => a.day - b.day);
  failedRows.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : 0));

  const [customerRows] = await sourcePool.query<RowDataPacket[]>(
    'SELECT hp_customer, nama_customer, kabupaten, provinsi, crm FROM data_customer',
  );
  const profiles = new Map<string, Profile>();
  for (const row of customerRows) {
    const phone = normalizePhone(row.hp_customer);
    if (!phone) continue;
    profiles.set(phone, {
      name: cleanText(row.nama_customer),
      kota: cleanText(row.kabupaten),
      provinsi: cleanText(row.provinsi),
      crm: cleanText(row.crm),
    });
  }

  const ordersByPhone = groupByPhone(orders);

  const refDate = orders.length ? orders[orders.length - 1].date : today;
  const ds: Dataset = {
    loadedAt: new Date(),
    lastUpload: await lastUploadAt(),
    refDate,
    refDay: toDay(refDate),
    orders,
    monthly: [...monthly.values()].sort((a, b) => a.month - b.month),
    totals,
    returns,
    returnsByPhone: groupByPhone(returns),
    failedDeliveries: failedByResi,
    failedRows,
    rowIdsByPhone,
    profiles,
    assignments: await loadAssignments(),
    views: new Map(),
    ordersByPhone,
  };
  // Filter default & "semua produk" dihitung sekarang agar halaman pertama tidak perlu menunggu.
  for (const filter of [DEFAULT_PRODUCT_FILTER, 'all']) ds.views.set(filter, buildView(ds, filter));
  return ds;
}

interface DatasetCache {
  current?: Dataset; // data terakhir yang berhasil dimuat
  loading?: Promise<Dataset>; // pemuatan ulang yang sedang berjalan
  loader: typeof loadFromDb;
}

const store = globalThis as unknown as { crmDataset?: DatasetCache };

function cacheState(): DatasetCache {
  // Saat dev, loader berbeda = kode ini baru di-hot-reload, jadi data lama dibuang. Tidak dicek di produksi:
  // instrumentation.ts dan halaman bisa memuat modul ini sebagai instance terpisah, tapi berbagi cache yang sama.
  const stale = process.env.NODE_ENV !== 'production' && store.crmDataset?.loader !== loadFromDb;
  if (!store.crmDataset || stale) store.crmDataset = { loader: loadFromDb };
  return store.crmDataset;
}

/** Muat ulang dari DB (paling banyak satu proses sekaligus). Data lama tetap dipakai sampai selesai. */
function startReload(): Promise<Dataset> {
  const state = cacheState();
  state.loading ??= loadFromDb()
    .then(async (ds) => {
      // Customer baru CSO langsung dibagikan ke tim CRM; jika gagal, data tetap dipakai.
      await distributeNewCustomers(ds).catch((err) => console.error('[crm] Pembagian customer ke CRM gagal:', err));
      // Ringkasan halaman utama dihitung sebelum data baru dipakai. Diimpor dinamis: summary.ts mengimpor modul ini.
      (await import('./summary')).warmSummaries(ds);
      state.current = ds;
      return ds;
    })
    .finally(() => {
      state.loading = undefined;
    });
  return state.loading;
}

/**
 * Data seluruh order. Hanya pemuatan pertama sejak server menyala yang perlu ditunggu;
 * setelah CACHE_TTL_MS data diperbarui di latar belakang sambil tetap menyajikan data sebelumnya.
 */
async function ensureDataset(): Promise<Dataset> {
  const { current } = cacheState();
  if (!current) return startReload();
  if (Date.now() - current.loadedAt.getTime() > CACHE_TTL_MS) {
    startReload().catch((err) => console.error('[crm] Gagal memperbarui data, tetap memakai data sebelumnya:', err));
  }
  return current;
}

export async function getDataset(): Promise<Dataset> {
  await connection();
  await requireUser(); // semua data customer hanya untuk user yang login
  return ensureDataset();
}

/** Dipanggil saat server menyala (src/instrumentation.ts) agar data siap sebelum ada yang membuka halaman. */
export function warmDataset() {
  const started = Date.now();
  startReload()
    .then((ds) => console.log(`[crm] Data siap: ${ds.totals.valid} order dalam ${Date.now() - started} ms`))
    .catch((err) => console.error('[crm] Pemanasan data gagal, akan dicoba lagi saat halaman dibuka:', err));
}

/** Tombol "Muat ulang data": tunggu sampai data terbaru selesai dimuat. */
export async function reloadDataset() {
  await startReload();
}

function statusOf(recency: number): CustomerStatus {
  if (recency <= STATUS_RULES.aktifMaxDays) return 'Aktif';
  if (recency <= STATUS_RULES.pasifMaxDays) return 'Pasif';
  return 'Churn';
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  let best = '';
  let bestCount = 0;
  for (const v of values) {
    if (!v) continue;
    const c = (counts.get(v) ?? 0) + 1;
    counts.set(v, c);
    if (c > bestCount) [best, bestCount] = [v, c];
  }
  return best;
}

function buildView(ds: Dataset, filter: string, period: { from: string; to: string; year: number | null } | null = null): CustomerView {
  const codes = (PRODUCT_FILTERS.find((p) => p.value === filter) ?? PRODUCT_FILTERS[0]).codes;
  const year = period?.year ?? null;
  const orders =
    codes || period
      ? ds.orders.filter((o) => (!codes || codes.includes(o.product)) && (!period || (o.date >= period.from && o.date <= period.to)))
      : ds.orders;
  // Per periode: Recency dihitung per akhir periode (mis. 31 Desember), atau data terakhir bila periode masih berjalan.
  const refDay = period ? Math.min(ds.refDay, toDay(period.to)) : ds.refDay;

  const grouped = groupByPhone(orders);

  const customers: Customer[] = [];
  for (const [phone, list] of grouped) {
    // Beberapa baris di hari yang sama dihitung sebagai 1 kali pembelian.
    const days = [...new Set(list.map((o) => o.day))];
    const first = list[0];
    const last = list[list.length - 1];
    const all = ds.ordersByPhone.get(phone);
    const lastAny = all?.[all.length - 1] ?? last;
    const profile = ds.profiles.get(phone);
    const recency = refDay - last.day;
    const lifetime = last.day - first.day;
    const name = [...list].reverse().find((o) => o.name)?.name || profile?.name || '(tanpa nama)';
    customers.push({
      phone,
      name,
      kota: last.kota || profile?.kota || mostCommon(list.map((o) => o.kota)),
      provinsi: last.provinsi || profile?.provinsi || '',
      crm: ds.assignments.get(phone)?.crm ?? profile?.crm ?? '',
      firstDate: first.date,
      lastDate: last.date,
      lastAnyDate: lastAny.date,
      boughtRecently: lastAny.day > last.day && ds.refDay - lastAny.day <= RECENT_BUY_DAYS,
      firstMonth: first.month,
      orders: days.length,
      ro: days.length - 1,
      qty: list.reduce((s, o) => s + o.qty, 0),
      spend: list.reduce((s, o) => s + o.total, 0),
      products: [...new Set(list.flatMap((o) => (o.parts ? o.parts.map((p) => p.product) : [o.product])))],
      lastProduct: last.product,
      lastCs: last.cs,
      firstChannel: first.channel,
      source: sourceOfChannel(first.channel),
      returs: ds.returnsByPhone.get(phone)?.length ?? 0,
      avgInterval: days.length > 1 ? Math.round(lifetime / (days.length - 1)) : null,
      recency,
      lifetime,
      r: scoreRecency(recency),
      f: scoreFrequency(days.length),
      m: 0,
      segment: 'lost',
      status: statusOf(recency),
    });
  }

  const breaks = quintileBreaks(customers.map((c) => c.spend));
  for (const c of customers) {
    c.m = scoreByBreaks(c.spend, breaks);
    c.segment = segmentOf(c.r, c.f);
  }

  return {
    filter,
    year,
    range: period ? { dari: period.from, sampai: period.to } : null,
    orders,
    customers,
    byPhone: new Map(customers.map((c) => [c.phone, c])),
    cache: new Map(),
  };
}

/**
 * Simpan hasil hitungan berat (cohort, grafik dashboard) per view, agar tidak dihitung ulang setiap halaman dibuka.
 * Cache ikut terbuang saat data dimuat ulang. Jangan dipakai untuk hasil yang bergantung pada CRM pemegang,
 * karena pembagian CRM mengubah customer tanpa memuat ulang data.
 */
export function memo<T>(view: CustomerView, key: string, compute: () => T): T {
  if (view.cache.has(key)) return view.cache.get(key) as T;
  const value = compute();
  view.cache.set(key, value);
  return value;
}

/** Tahun-tahun yang ada di data, untuk pilihan filter. */
export function dataYears(ds: Dataset): string[] {
  const years: string[] = [];
  for (let y = +START_DATE.slice(0, 4); y <= +ds.refDate.slice(0, 4); y++) years.push(String(y));
  return years;
}

/**
 * Profil customer + RFM untuk filter produk tertentu (di-memo per dataset).
 * Dengan `year`, hanya order tahun tsb yang dihitung (RFM per tahun).
 */
/** Periode view dari parameter: tahun "2025", atau rentang "2026-12-01_2026-12-19". Selain itu null (semua data). */
function parsePeriode(ds: Dataset, periode: string): { key: string; from: string; to: string; year: number | null } | null {
  if (dataYears(ds).includes(periode)) return { key: periode, from: `${periode}-01-01`, to: `${periode}-12-31`, year: +periode };
  const m = periode.match(/^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/);
  if (!m || Number.isNaN(Date.parse(m[1])) || Number.isNaN(Date.parse(m[2]))) return null;
  const [from, to] = m[1] <= m[2] ? [m[1], m[2]] : [m[2], m[1]];
  // Rentang yang mencakup semua data = tanpa periode.
  if (from <= START_DATE && to >= ds.refDate) return null;
  // Rentang tepat satu tahun kalender dipakai sebagai periode tahun (view & tampilannya sama).
  if (from.endsWith('-01-01') && to === `${from.slice(0, 4)}-12-31` && dataYears(ds).includes(from.slice(0, 4))) return parsePeriode(ds, from.slice(0, 4));
  return { key: `${from}_${to}`, from, to, year: null };
}

/** Parameter `periode` untuk rentang tanggal (lihat getView). */
export const periodeOf = (r: { dari: string; sampai: string }) => `${r.dari}_${r.sampai}`;

export async function getView(filter: string = DEFAULT_PRODUCT_FILTER, periode = ''): Promise<{ ds: Dataset; view: CustomerView }> {
  const ds = await getDataset();
  const productKey = PRODUCT_FILTERS.some((p) => p.value === filter) ? filter : DEFAULT_PRODUCT_FILTER;
  const period = parsePeriode(ds, periode);
  const key = period ? `${productKey}@${period.key}` : productKey;
  let view = ds.views.get(key);
  if (!view) {
    view = buildView(ds, productKey, period);
    // View rentang tanggal disimpan juga di memori; batasi supaya pilihan rentang yang berganti-ganti tidak menumpuk.
    if (period && !period.year) {
      const ranged = [...ds.views.keys()].filter((k) => /@\d{4}-\d{2}-\d{2}_/.test(k));
      if (ranged.length >= 12) ds.views.delete(ranged[0]);
    }
    ds.views.set(key, view);
  }
  return { ds, view };
}
