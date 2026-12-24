// Capaian CS dari data order (tanpa input manual): closing (alamat), box, omset per CS per hari / bulan.
// Dipakai halaman Progres CS Harian dan Pertumbuhan Tim CRM.
import type { Dataset, Order } from './dataset';
import { CHANNEL_CRM, ProductCode } from './normalize';

export type Tim = 'CRM' | 'CSO';
export const timOf = (o: Order): Tim => (o.channel === CHANNEL_CRM ? 'CRM' : 'CSO');

/** Pembelian ke berapa (0 = customer baru, 1 = RO 1, 2 = RO 2, ...) untuk tiap order, dihitung per hari beli. */
const roCache = new WeakMap<Dataset, Map<Order, number>>();
export function roIndex(ds: Dataset): Map<Order, number> {
  let map = roCache.get(ds);
  if (map) return map;
  map = new Map();
  for (const list of ds.ordersByPhone.values()) {
    let idx = -1;
    let lastDay = -1;
    for (const o of list) {
      if (o.day !== lastDay) {
        idx++;
        lastDay = o.day;
      }
      map.set(o, idx);
    }
  }
  roCache.set(ds, map);
  return map;
}

export interface Capaian {
  closing: number; // no. HP unik per hari, dijumlah
  qty: number;
  omset: number;
  ro1: number; // closing yang merupakan pembelian ke-2
  ro2: number; // closing pembelian ke-3 dst.
  baru: number; // closing customer baru (pembelian pertama)
}

export const emptyCapaian = (): Capaian => ({ closing: 0, qty: 0, omset: 0, ro1: 0, ro2: 0, baru: 0 });

export interface CsCapaian {
  tim: Tim;
  cs: string;
  total: Capaian;
  byKey: Map<string, Capaian>; // per tanggal (YYYY-MM-DD) atau per bulan (YYYY-MM)
}

/**
 * Capaian per CS untuk order tanggal from..to. `keyOf` menentukan pengelompokan waktu (hari / bulan).
 * Beberapa order 1 customer di hari yang sama oleh CS yang sama = 1 closing.
 * `codes` = filter produk. Order bundling beda produk: box & omset dihitung dari bagian produk yang difilter,
 * closing hanya di produk utama order (produk dengan omset terbesar).
 */
export function capaianPerCs(
  ds: Dataset,
  from: string,
  to: string,
  keyOf: (o: Order) => string,
  filter: (o: Order) => boolean = () => true,
  codes: ProductCode[] | null = null,
): CsCapaian[] {
  const ro = roIndex(ds);
  const result = new Map<string, CsCapaian>();
  const seen = new Set<string>();
  for (const o of ds.orders) {
    if (o.date < from || o.date > to || o.cs === '-' || !filter(o)) continue;
    let qty = o.qty;
    let omset = o.total;
    let main = true;
    if (codes) {
      if (o.parts) {
        const inside = o.parts.filter((p) => codes.includes(p.product));
        if (!inside.length) continue;
        qty = inside.reduce((s, p) => s + p.qty, 0);
        omset = inside.reduce((s, p) => s + p.omset, 0);
        main = codes.includes(o.product);
      } else if (!codes.includes(o.product)) continue;
    }
    const tim = timOf(o);
    const id = `${tim}|${o.cs}`;
    let row = result.get(id);
    if (!row) result.set(id, (row = { tim, cs: o.cs, total: emptyCapaian(), byKey: new Map() }));
    const key = keyOf(o);
    let c = row.byKey.get(key);
    if (!c) row.byKey.set(key, (c = emptyCapaian()));
    for (const target of [c, row.total]) {
      target.qty += qty;
      target.omset += omset;
    }
    if (!main) continue; // bagian produk tambahan dari order bundling: tanpa closing
    const buyer = `${id}|${o.date}|${o.phone}`;
    if (seen.has(buyer)) continue;
    seen.add(buyer);
    const n = ro.get(o) ?? 0;
    for (const target of [c, row.total]) {
      target.closing++;
      if (n === 0) target.baru++;
      else if (n === 1) target.ro1++;
      else target.ro2++;
    }
  }
  return [...result.values()].sort((a, b) => a.tim.localeCompare(b.tim) || b.total.qty - a.total.qty);
}

/**
 * Kunci nama CS / CRM: kata pertama huruf kecil, jadi variasi penulisan satu orang jadi satu,
 * mis. "SHERLY", "sherly:-", "SHERLY_FR", "Sherly_fr" -> "sherly"; "Fitria gm premium" -> "fitria".
 */
export const csKey = (name: string) => name.toLowerCase().match(/[a-z]+/)?.[0] ?? '';

export const productFilter = (codes: ProductCode[] | null) => (o: Order) => !codes || codes.includes(o.product);
