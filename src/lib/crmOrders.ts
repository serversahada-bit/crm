// Order CRM (repeat order) per bulan langsung dari data_transaksi, lengkap dengan biaya promo per order:
// diskon ongkir (kolom diskon = ongkir + fee COD yang ditanggung), cashback (keterangan "CASHBACK 10000") dan
// hadiah / free produk (kolom hadiah, "1_Nama;").
// Dipakai halaman otomatis: Omset & Promo Harian, Performa Blast CRM.
import type { RowDataPacket } from 'mysql2';
import { CACHE_TTL_MS, NON_CUSTOMER_CS, NON_CUSTOMER_CS_PREFIX } from './config';
import type { Dataset } from './dataset';
import { sourcePool } from './db';
import {
  BUNDLE_COLUMNS_SQL,
  classifyChannel,
  classifyProduct,
  CHANNEL_CRM,
  cleanText,
  isCancelled,
  normalizePhone,
  parseQty,
  parseRupiah,
  ProductCode,
  ProductPart,
  splitBundle,
  titleCase,
} from './normalize';

export interface GiftItem {
  name: string;
  qty: number;
  product: boolean; // produk gratis (Gamamilk dll.), selain itu merchandise (toples, gelas, totebag, ...)
}

export interface CrmOrder {
  date: string; // YYYY-MM-DD
  phone: string; // '' bila no. HP tidak valid
  product: ProductCode; // produk utama (bundling: produk dengan omset terbesar)
  parts: ProductPart[] | null; // rincian per produk bila order bundling beda produk, selain itu null
  /** Bagian produk tambahan dari order bundling (lihat splitByProduct): hanya omset & box, bukan order / closing. */
  extra?: boolean;
  cs: string;
  omset: number;
  qty: number;
  ongkir: number; // ongkir order
  fee: number; // fee COD
  diskon: number; // potongan ongkir + fee yang ditanggung (voucher ongkir)
  cashback: number; // cashback (dicatat di keterangan "CASHBACK 10000"; harga sudah dipotong, jadi omset sudah bersih)
  gifts: GiftItem[];
}

/** "...RO1.CASHBACK 10000" / "cashback 10.000" -> 10000; 0 bila tidak ada nominal. */
export function parseCashback(note: string | null): number {
  const m = String(note ?? '').match(/cash\s*back\D{0,5}([\d.,]+)/i);
  const n = m ? Number(m[1].replace(/[.,]/g, '')) : 0;
  return Number.isFinite(n) && n < 10_000_000 ? n : 0;
}

/** "1_Toples CRM 1000ml All Product Jakarta; 1_Gamamilk Plus Eco;" -> daftar hadiah. */
export function parseGifts(raw: string | null): GiftItem[] {
  return String(raw ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^(\d+)\s*_\s*(.+)$/);
      const qty = m ? Number(m[1]) : 1;
      const name = (m ? m[2] : s).trim();
      const merch = /toples|gelas|mug|totebag|tote bag|tas|botol|tumbler|hadiah|kaos|payung/i.test(name);
      return { name, qty: Number.isFinite(qty) && qty > 0 ? qty : 1, product: !merch && /gamamilk|etacefit|pheno|nait|sereal/i.test(name) };
    });
}

const num = (v: unknown) => {
  const n = Number(String(v ?? '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

function isNonCustomer(cs: string): boolean {
  const lower = cs.toLowerCase();
  return NON_CUSTOMER_CS_PREFIX.some((p) => lower.startsWith(p)) || lower.split(/[^a-z]+/).some((w) => NON_CUSTOMER_CS.includes(w));
}

const cache = globalThis as unknown as { crmOrdersMonth?: Map<string, { at: number; rows: CrmOrder[] }> };

/**
 * Order CRM sukses (tanpa batal, retur / gagal kirim, marketplace, non-customer) pada rentang tanggal from..to.
 * Disimpan di memori selama CACHE_TTL_MS per rentang.
 */
export async function loadCrmOrders(ds: Dataset, from: string, to: string): Promise<CrmOrder[]> {
  const store = (cache.crmOrdersMonth ??= new Map());
  const key = `${from}|${to}`;
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;

  const [rows] = await sourcePool.query<RowDataPacket[]>(
    `SELECT time_stamp, contack, barang, barang_1, LEFT(isi_paket, 40) AS isi, LEFT(keterangan, 60) AS ket, tipe_pembayaran, adv, ro, cs,
            total_harga, jumlah, jumlah_1, ${BUNDLE_COLUMNS_SQL}, resi, LEFT(status, 60) AS status, ongkir, fee, diskon, hadiah,
            IF(keterangan LIKE '%cash%back%', SUBSTRING(keterangan, LOCATE('CASH', UPPER(keterangan)), 40), '') AS cashback_note
       FROM data_transaksi
      WHERE time_stamp >= ? AND time_stamp < DATE_ADD(?, INTERVAL 1 DAY) AND adv LIKE 'CRM%'`,
    [from, to],
  );
  const out: CrmOrder[] = [];
  for (const r of rows) {
    if (isCancelled(r.status) || (r.resi && ds.failedDeliveries.has(r.resi))) continue;
    if (classifyChannel(r.ket, r.tipe_pembayaran, r.adv, r.ro) !== CHANNEL_CRM) continue;
    const cs = cleanText(r.cs) ? titleCase(cleanText(r.cs)) : '-';
    if (isNonCustomer(cs)) continue;
    const omset = parseRupiah(r.total_harga);
    const qty = parseQty(r.jumlah ?? r.jumlah_1);
    const parts = splitBundle(r, omset, qty);
    out.push({
      date: String(r.time_stamp).slice(0, 10),
      phone: normalizePhone(r.contack) ?? '',
      product: parts?.[0].product ?? classifyProduct(r as { barang_1: string; barang: string; isi: string; ket: string }),
      parts,
      cs,
      omset,
      qty,
      ongkir: num(r.ongkir),
      fee: num(r.fee),
      diskon: num(r.diskon),
      cashback: parseCashback(r.cashback_note),
      gifts: parseGifts(r.hadiah),
    });
  }
  if (store.size > 24) store.clear();
  store.set(key, { at: Date.now(), rows: out });
  return out;
}

export interface DayTotals {
  orders: number;
  closing: number; // customer unik (beberapa order 1 no. HP di hari yang sama = 1 closing)
  qty: number;
  omset: number;
  diskon: number;
  ongkir: number;
  fee: number;
  cashback: number; // rupiah
  cashbackOrders: number;
  freeProduk: number; // pcs
  hadiah: number; // pcs merchandise
}

export function emptyTotals(): DayTotals {
  return { orders: 0, closing: 0, qty: 0, omset: 0, diskon: 0, ongkir: 0, fee: 0, cashback: 0, cashbackOrders: 0, freeProduk: 0, hadiah: 0 };
}

/**
 * Untuk laporan per produk: order bundling beda produk dipecah. Produk utama membawa order, closing, biaya promo &
 * hadiah dengan omset & box bagiannya sendiri; produk lain jadi baris `extra` yang hanya membawa omset & box.
 * Order biasa tidak berubah, dan total semua produk tetap sama dengan sebelum dipecah.
 */
export function splitByProduct(orders: CrmOrder[]): CrmOrder[] {
  if (!orders.some((o) => o.parts)) return orders;
  return orders.flatMap((o) => {
    if (!o.parts) return [o];
    const [main, ...rest] = o.parts;
    return [
      { ...o, product: main.product, omset: main.omset, qty: main.qty },
      ...rest.map((p) => ({ ...o, product: p.product, omset: p.omset, qty: p.qty, extra: true, diskon: 0, ongkir: 0, fee: 0, cashback: 0, gifts: [] })),
    ];
  });
}

/** Jumlahkan order per kunci (mis. tanggal, atau tanggal|produk). Closing = no. HP unik per kunci. */
export function totalsBy(orders: CrmOrder[], keyOf: (o: CrmOrder) => string): Map<string, DayTotals> {
  const map = new Map<string, DayTotals>();
  const seen = new Set<string>();
  orders.forEach((o, i) => {
    const key = keyOf(o);
    let t = map.get(key);
    if (!t) map.set(key, (t = emptyTotals()));
    if (o.extra) {
      t.qty += o.qty;
      t.omset += o.omset;
      return;
    }
    t.orders++;
    const buyer = `${key}|${o.phone || `#${i}`}`; // order tanpa no. HP valid dihitung sendiri-sendiri
    if (!seen.has(buyer)) {
      seen.add(buyer);
      t.closing++;
    }
    t.qty += o.qty;
    t.omset += o.omset;
    t.diskon += o.diskon;
    t.ongkir += o.ongkir;
    t.fee += o.fee;
    t.cashback += o.cashback;
    if (o.cashback) t.cashbackOrders++;
    for (const g of o.gifts) {
      if (g.product) t.freeProduk += g.qty;
      else t.hadiah += g.qty;
    }
  });
  return map;
}

export function sumTotals(list: DayTotals[]): DayTotals {
  const t = emptyTotals();
  for (const x of list) for (const k of Object.keys(t) as (keyof DayTotals)[]) t[k] += x[k];
  return t;
}

/** Semua tanggal dalam bulan "YYYY-MM" sampai `until` (inklusif), terbaru dulu. */
export function monthDays(month: string, until: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days: string[] = [];
  for (let d = last; d >= 1; d--) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (date <= until) days.push(date);
  }
  return days;
}
