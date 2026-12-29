// Pembersihan data mentah dari tabel data_transaksi / data_customer.

export type ProductCode = 'GM' | 'GMP' | 'GMPLUS' | 'SEREAL' | 'ETF' | 'PB' | 'GNAIT' | 'LAIN';

export const PRODUCT_LABEL: Record<ProductCode, string> = {
  GM: 'Gamamilk',
  GMP: 'Gamamilk Premium',
  GMPLUS: 'Gamamilk Plus',
  SEREAL: 'Gamamilk Sereal',
  ETF: 'Etacefit',
  PB: 'Phenobody',
  GNAIT: 'Gnait',
  LAIN: 'Tidak diketahui',
};

/** Pilihan filter produk. "gamamilk" = semua varian Gamamilk. */
export const PRODUCT_FILTERS: { value: string; label: string; codes: ProductCode[] | null }[] = [
  { value: 'gamamilk', label: 'Gamamilk (semua varian)', codes: ['GM', 'GMP', 'GMPLUS', 'SEREAL'] },
  { value: 'GM', label: 'Gamamilk Reguler', codes: ['GM'] },
  { value: 'GMP', label: 'Gamamilk Premium', codes: ['GMP'] },
  { value: 'GMPLUS', label: 'Gamamilk Plus', codes: ['GMPLUS'] },
  { value: 'SEREAL', label: 'Gamamilk Sereal', codes: ['SEREAL'] },
  { value: 'ETF', label: 'Etacefit', codes: ['ETF'] },
  { value: 'PB', label: 'Phenobody', codes: ['PB'] },
  { value: 'GNAIT', label: 'Gnait', codes: ['GNAIT'] },
  { value: 'all', label: 'Semua produk', codes: null },
];

export const DEFAULT_PRODUCT_FILTER = 'gamamilk';

/** Nomor luar negeri yang diterima apa adanya: [kode negara, jumlah digit total]. Hong Kong = 852 + 8 digit. */
const FOREIGN_PHONES: [string, number][] = [['852', 11]];

/**
 * Menyeragamkan nomor HP ke format 628xxxxxxxxx (tanpa +, spasi, atau -). Nomor Hong Kong tetap 852xxxxxxxx.
 * Nomor yang disamarkan marketplace (mengandung *) atau tidak valid menghasilkan null.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw || raw.includes('*')) return null;
  let digits = raw.replace(/\D/g, '');
  // Dicek sebelum aturan "8xx" karena 852xxxxxxxx bisa terbaca sebagai 0852 (Telkomsel).
  if (FOREIGN_PHONES.some(([code, length]) => digits.startsWith(code) && digits.length === length)) return digits;
  if (digits.startsWith('0')) digits = '62' + digits.slice(1);
  else if (digits.startsWith('8')) digits = '62' + digits;
  if (!digits.startsWith('628') || digits.length < 10 || digits.length > 15) return null;
  return digits;
}

function matchProduct(text: string | null | undefined, allowShortCode: boolean): ProductCode | null {
  if (!text) return null;
  const s = text.toUpperCase();
  if (s.includes('ETACEFIT') || (allowShortCode && /^EC\d/.test(s))) return 'ETF';
  if (s.includes('PHENO')) return 'PB';
  if (s.includes('GNAIT')) return 'GNAIT';
  if (s.includes('GAMAMILK PREMIUM') || (allowShortCode && /(^|[^A-Z])GMP/.test(s))) return 'GMP';
  if (s.includes('GAMAMILK PLUS')) return 'GMPLUS';
  if (s.includes('SEREAL') || s.includes('CEREAL')) return 'SEREAL';
  if (s.includes('GAMAMILK') || (allowShortCode && /(^|[^A-Z])GM([^A-Z]|$)|^GM\d/.test(s))) return 'GM';
  return null;
}

/** Harga item order diisi angka bukan nol (kolom harga_n kadang berisi sampah tanggal, mis. "02/12/2652": dianggap terisi). */
const isPaid = (harga: unknown) => /[1-9]/.test(String(harga ?? ''));

/**
 * Nama barang produk utama order: barang_1, kecuali barang_1 adalah hadiah gratis (harga_1 kosong / 0) dan ada item
 * berikutnya yang dibayar. Contoh paket hadiah "R-1_PB_4_GM": barang_1 = PHENOBODY Rp0 (hadiah), barang_2 = GAMAMILK
 * 4 box Rp356.000 -> produknya Gamamilk. Butuh kolom harga_1 & barang_n/harga_n (BUNDLE_COLUMNS_SQL); tanpa kolom itu
 * tetap barang_1.
 */
function mainItemName(row: Record<string, unknown>): string | null {
  const first = (row.barang_1 as string | null) ?? null;
  if (!('harga_1' in row) || isPaid(row.harga_1)) return first;
  for (let i = 2; i <= BUNDLE_ITEMS; i++) {
    const name = row[`barang_${i}`];
    if (typeof name === 'string' && isPaid(row[`harga_${i}`]) && matchProduct(name, true)) return name;
  }
  return first;
}

/**
 * Menentukan produk dari kolom yang paling bersih dulu, lalu kolom cadangan. Produk = barang pertama yang dibayar
 * (hadiah gratis di depan dilewati), seluruh order ikut produk itu.
 */
export function classifyProduct(row: {
  barang_1: string | null;
  barang: string | null;
  isi: string | null;
  ket: string | null;
  [column: string]: unknown;
}): ProductCode {
  return (
    matchProduct(mainItemName(row), true) ??
    matchProduct(row.barang, true) ??
    matchProduct(row.isi, true) ??
    matchProduct(row.ket, true) ??
    // Kode paket R-n / S-n tanpa nama produk (mis. Des 2024): ±97% kode ini dipakai order Gamamilk.
    (/^[RS]-\d/i.test(row.isi ?? '') ? 'GM' : 'LAIN')
  );
}

/** Bagian satu order bundling untuk satu produk. */
export interface ProductPart {
  product: ProductCode;
  qty: number; // box
  omset: number;
}

const BUNDLE_ITEMS = 5;

/**
 * Kolom item order (barang_n, jumlah_n, harga_n) untuk SELECT data_transaksi. barang_1 & jumlah_1 sudah dipilih
 * di query masing-masing, jadi di sini hanya harga_1 dan item ke-2 dst.
 */
export const BUNDLE_COLUMNS_SQL = [
  'harga_1',
  ...Array.from({ length: BUNDLE_ITEMS - 1 }, (_, i) => `LEFT(barang_${i + 2}, 40) AS barang_${i + 2}, jumlah_${i + 2}, harga_${i + 2}`),
].join(', ');

/**
 * Pecah order bundling per produk, mis. 261130RMCJA33 = Gamamilk Plus Eco 1 box Rp25.000 + Gamamilk 4 box Rp270.000.
 * Hasil null bila order hanya berisi 1 produk berbayar (kasus umum): pakai produk order apa adanya.
 * Omset dibagi sesuai porsi harga_n (item gratis / harga 0 tidak dapat omset), box sesuai jumlah_n. Sisa pembulatan
 * dan selisih box masuk produk utama, jadi total omset & box order tetap sama. Urutan: produk dengan harga terbesar
 * dulu = produk utama order (tempat order & closing dihitung).
 */
export function splitBundle(row: Record<string, unknown>, total: number, qty: number): ProductPart[] | null {
  const items = new Map<ProductCode, { harga: number; qty: number }>();
  for (let i = 1; i <= BUNDLE_ITEMS; i++) {
    const harga = parseRupiah(row[`harga_${i}`] == null ? null : String(row[`harga_${i}`]));
    if (!harga) continue;
    const product = matchProduct(row[`barang_${i}`] == null ? null : String(row[`barang_${i}`]), true);
    if (!product) continue;
    const n = parseInt(String(row[`jumlah_${i}`] ?? '').replace(/[^\d]/g, ''), 10);
    const item = items.get(product) ?? { harga: 0, qty: 0 };
    item.harga += harga;
    item.qty += Number.isFinite(n) && n > 0 && n < 1000 ? n : 0;
    items.set(product, item);
  }
  if (items.size < 2) return null;
  const list = [...items].sort((a, b) => b[1].harga - a[1].harga);
  const sumHarga = list.reduce((s, [, x]) => s + x.harga, 0);
  const parts: ProductPart[] = list.map(([product, x]) => ({ product, qty: x.qty, omset: Math.round((total * x.harga) / sumHarga) }));
  const rest = parts.slice(1);
  parts[0].omset = total - rest.reduce((s, p) => s + p.omset, 0);
  parts[0].qty = Math.max(0, qty - rest.reduce((s, p) => s + p.qty, 0));
  return parts;
}

/** Label produk order: "Gamamilk", atau "Gamamilk + Gamamilk Plus" untuk order bundling. */
export function productLabelOf(o: { product: ProductCode; parts?: ProductPart[] | null }): string {
  return o.parts ? o.parts.map((p) => PRODUCT_LABEL[p.product]).join(' + ') : PRODUCT_LABEL[o.product];
}

export const CHANNEL_CRM = 'CRM (Repeat Order)';
/** Order dari iklan / WA yang ditangani CS akuisisi (CSO). */
export const CHANNEL_CSO = 'Iklan / WA (Akuisisi)';

/** Order dari data customer marketplace / TikTok yang di-follow up CS (adv "CRM:MP", "CRM:DATA MP", ro "MP", dst.). */
export const CHANNEL_DATA_MP = 'Data MP / TikTok';

/**
 * Tanda data MP di kolom adv atau ro: "CRM:MP", "CRM:DATA MP", "CRM:DATAMP", "CRM:DATADARIMP", "CRM:customer mp",
 * ro "MP" / "1MP". "MT", "CRM:Platform", dll. tidak ikut. Sama persis dengan MP_TAG_SQL.
 */
const MP_TAG = /(^|[^a-z])mp([^a-z]|$)|datamp|darimp/i;
const MP_TAG_SQL = "'(^|[^a-z])mp([^a-z]|$)|datamp|darimp'";

/** Channel penjualan, diturunkan dari keterangan, tipe pembayaran, serta kolom adv dan ro. */
export function classifyChannel(ket: string | null, payment: string | null, adv: string | null, ro?: string | null): string {
  const s = `${ket ?? ''} ${payment ?? ''}`.toLowerCase();
  if (s.includes('shopee')) return 'Shopee';
  if (s.includes('tiktok')) return 'TikTok';
  if (s.includes('lazada')) return 'Lazada';
  if (s.includes('tokopedia')) return 'Tokopedia';
  if (MP_TAG.test(adv ?? '') || MP_TAG.test(ro ?? '')) return CHANNEL_DATA_MP;
  if ((adv ?? '').toUpperCase().startsWith('CRM')) return CHANNEL_CRM;
  return CHANNEL_CSO;
}

/**
 * Channel marketplace / data MP. Order dari channel ini bukan data CRM: tidak dimuat sama sekali, jadi tidak muncul
 * di menu mana pun (customer, RFM, pembagian, kampanye, laporan otomatis) dan tidak tampil di Riwayat Transaksi.
 */
export const MARKETPLACE_CHANNELS = ['Shopee', 'TikTok', 'Lazada', 'Tokopedia', CHANNEL_DATA_MP];

export function isMarketplace(channel: string): boolean {
  return MARKETPLACE_CHANNELS.includes(channel);
}

/** Kondisi SQL (tabel data_transaksi) yang sama dengan classifyChannel untuk order marketplace / data MP. */
export const MARKETPLACE_SQL =
  "(CONCAT(IFNULL(LEFT(keterangan, 60), ''), ' ', IFNULL(tipe_pembayaran, '')) REGEXP 'shopee|tiktok|lazada|tokopedia'" +
  ` OR IFNULL(adv, '') REGEXP ${MP_TAG_SQL} OR IFNULL(ro, '') REGEXP ${MP_TAG_SQL})`;

export type CustomerSource = 'cso' | 'crm';

/** Sumber customer = channel order pertamanya. Order marketplace tidak dimuat, jadi hanya CSO atau CRM. */
export const CUSTOMER_SOURCES: { value: CustomerSource; label: string }[] = [
  { value: 'cso', label: 'CSO (iklan / WA)' },
  { value: 'crm', label: 'CRM' },
];

export function sourceOfChannel(channel: string): CustomerSource {
  return channel === CHANNEL_CRM ? 'crm' : 'cso';
}

const CANCELLED = /batal|cancel|return|retur|gagal|lost by/i;

export function isCancelled(status: string | null): boolean {
  return !!status && CANCELLED.test(status);
}

/** Angka rupiah dari kolom teks. Nilai < 1.000 dianggap salah input dan diabaikan. */
export function parseRupiah(raw: string | null): number {
  const n = Number((raw ?? '').replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n >= 1000 ? n : 0;
}

export function parseQty(raw: string | null): number {
  const n = parseInt((raw ?? '').replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) && n > 0 && n < 1000 ? n : 1;
}

export function cleanText(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  return s === '-' || s.includes('*') || s.startsWith('#') ? '' : s;
}

/** "indri", "INDRI " -> "Indri" agar nama CS yang sama tidak terhitung dua kali. */
export function titleCase(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/(^|[\s.(-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

export function waLink(phone: string, text?: string): string {
  return `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
