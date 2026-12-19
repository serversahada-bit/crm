// Ringkasan halaman yang berat dihitung (customer per bulan, statistik RFM), di-cache per view sampai data dimuat ulang.
import { cohortSummary, sourceComparison } from './cohort';
import { filterCustomers, readCustomerFilters } from './customerQuery';
import { CustomerView, Dataset, memo } from './dataset';
import { DEFAULT_PRODUCT_FILTER } from './normalize';
import { quintileBreaks, SEGMENTS } from './rfm';

/** Customer unik per bulan: baru (order pertama di bulan itu) vs RO, plus omzet. Urut bulan. */
export function monthlyCustomers(view: CustomerView) {
  return memo(view, 'dashboard-bulanan', () => {
    const perMonth = new Map<number, { fresh: number; ro: number; omzet: number }>();
    const lastMonth = new Map<string, number>(); // order urut tanggal: cukup ingat bulan terakhir tiap customer
    for (const o of view.orders) {
      let m = perMonth.get(o.month);
      if (!m) perMonth.set(o.month, (m = { fresh: 0, ro: 0, omzet: 0 }));
      m.omzet += o.total;
      if (lastMonth.get(o.phone) === o.month) continue;
      lastMonth.set(o.phone, o.month);
      if (view.byPhone.get(o.phone)!.firstMonth === o.month) m.fresh++;
      else m.ro++;
    }
    return [...perMonth.entries()].sort((a, b) => a[0] - b[0]);
  });
}

/** Statistik per segmen, peta Recency x Frequency, dan batas kuintil Monetary. */
export function rfmSummary(view: CustomerView) {
  return memo(view, 'rfm', () => {
    const cs = view.customers;
    const stats = new Map(SEGMENTS.map((s) => [s.id, { count: 0, spend: 0, recency: 0, orders: 0, recent: 0 }]));
    const grid = Array.from({ length: 5 }, () => new Array<number>(5).fill(0)); // grid[r-1][f-1]
    for (const c of cs) {
      const s = stats.get(c.segment)!;
      s.count++;
      s.spend += c.spend;
      s.recency += c.recency;
      s.orders += c.orders;
      if (c.boughtRecently) s.recent++; // baru beli produk lain / tahun berikutnya: tidak ikut daftar & Excel segmen
      grid[c.r - 1][c.f - 1]++;
    }
    return {
      totalSpend: cs.reduce((s, c) => s + c.spend, 0),
      stats,
      grid,
      gridMax: Math.max(1, ...grid.flat()),
      mBreaks: quintileBreaks(cs.map((c) => c.spend)),
    };
  });
}

/**
 * Hitung ringkasan halaman utama untuk filter bawaan segera setelah data dimuat,
 * agar pengunjung pertama tidak perlu menunggu.
 */
export function warmSummaries(ds: Dataset) {
  const view = ds.views.get(DEFAULT_PRODUCT_FILTER);
  if (!view) return;
  monthlyCustomers(view);
  rfmSummary(view);
  cohortSummary(ds, view, null, '');
  sourceComparison(ds, view, null);
  filterCustomers(view, readCustomerFilters({}));
}

export interface CityStat {
  kota: string;
  provinsi: string; // provinsi yang paling sering muncul untuk kota ini
  customers: number;
  repeaters: number; // customer yang beli lebih dari 1x
  active: number;
  orders: number;
  qty: number;
  omzet: number;
}

const mostCommon = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';

/** Nama tampilan kota: penulisan terbanyak yang bukan huruf besar semua; bila semuanya huruf besar, jadikan "Kabupaten Bekasi". */
function cityName(names: Map<string, number>): string {
  const isCaps = (s: string) => s === s.toUpperCase();
  const best = [...names.entries()].sort((a, b) => Number(isCaps(a[0])) - Number(isCaps(b[0])) || b[1] - a[1])[0]?.[0] ?? '';
  return isCaps(best) ? best.toLowerCase().replace(/(^|[\s(/-])\p{L}/gu, (m) => m.toUpperCase()) : best;
}

/**
 * Ringkasan penjualan per kota dari customer teridentifikasi (order valid saja). Urut jumlah customer terbanyak.
 * Penulisan kota yang hanya beda huruf besar/kecil/spasi digabung ("KOTA BEKASI" = "Kota Bekasi"); "Bekasi" dan
 * "Kabupaten Bekasi" tetap terpisah karena tidak bisa dipastikan kota atau kabupaten.
 * `channel` (opsional) = hanya customer dengan channel akuisisi (order pertama) tsb.
 */
export function cityStats(view: CustomerView, channel = ''): CityStat[] {
  return memo(view, `kota|${channel}`, () => {
    const map = new Map<string, CityStat & { prov: Map<string, number>; names: Map<string, number> }>();
    for (const c of view.customers) {
      if (!c.kota || (channel && c.firstChannel !== channel)) continue;
      const key = c.kota.trim().replace(/\s+/g, ' ').toLowerCase();
      let s = map.get(key);
      if (!s) map.set(key, (s = { kota: '', provinsi: '', customers: 0, repeaters: 0, active: 0, orders: 0, qty: 0, omzet: 0, prov: new Map(), names: new Map() }));
      s.customers++;
      if (c.orders > 1) s.repeaters++;
      if (c.status === 'Aktif') s.active++;
      s.orders += c.orders;
      s.qty += c.qty;
      s.omzet += c.spend;
      s.names.set(c.kota, (s.names.get(c.kota) ?? 0) + 1);
      if (c.provinsi) s.prov.set(c.provinsi, (s.prov.get(c.provinsi) ?? 0) + 1);
    }
    return [...map.values()]
      .map(({ prov, names, ...s }) => ({ ...s, kota: cityName(names), provinsi: mostCommon(prov) }))
      .sort((a, b) => b.customers - a.customers || b.omzet - a.omzet);
  });
}

/** Channel akuisisi (channel order pertama) beserta jumlah customer-nya, terbanyak dulu. */
export function acquisitionChannels(view: CustomerView): [string, number][] {
  return memo(view, 'channel-akuisisi', () => {
    const map = new Map<string, number>();
    for (const c of view.customers) if (c.firstChannel) map.set(c.firstChannel, (map.get(c.firstChannel) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  });
}
