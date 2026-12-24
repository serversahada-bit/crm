// Mencocokkan closing kampanye dengan rekap closing tim. Tim biasanya menempel kolom / baris dari Google Sheet atau Excel
// (nama, tanggal, no. HP, kode booking, resi, qty, ...): no. HP dan kode booking / resi diambil otomatis, sisanya diabaikan.
// Isian yang tidak cocok diberi alasan supaya tim tahu apa yang perlu dicek.
import type { RowDataPacket } from 'mysql2';
import type { Dataset } from './dataset';
import { sourcePool } from './db';
import { Campaign, CampaignProgress, isBoughtBefore, MemberResult } from './kampanye';
import { classifyChannel, isCancelled, isMarketplace, normalizePhone, PRODUCT_LABEL } from './normalize';
import { SEGMENT_BY_ID } from './rfm';

export interface UnmatchedEntry {
  token: string; // isian tim apa adanya (no. HP / kode booking / resi)
  reason: string;
}

export interface MatchResult {
  matched: string[]; // no. HP customer closing yang cocok
  unmatched: UnmatchedEntry[];
  tokens: number; // jumlah no. HP + kode yang terbaca
}

/** Maksimal isian yang dibaca sekali cocokkan. */
const MAX_TOKENS = 3000;

// No. HP: 08.., 628.., +62 8.., 8.. (boleh dipisah spasi / titik / strip), tidak menempel huruf/angka lain (mis. resi IDV8000...).
const PHONE_RE = /(?<![A-Za-z0-9])(?:\+?62[ .-]?|0)?8\d(?:[ .-]?\d){7,12}(?![A-Za-z0-9])/g;
// Kode booking / resi: huruf+angka (261111RJBDA03, IDV8000524920404) atau angka panjang (resi 1369578501).
const CODE_RE = /(?<![A-Za-z0-9])(?:(?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,25}|\d{10,20})(?![A-Za-z0-9])/g;
// Angka yang sudah dirusak Excel jadi notasi ilmiah, mis. 6,28133E+11: digit aslinya hilang.
const SCIENTIFIC_RE = /(?<![A-Za-z0-9])\d[.,]\d+E\+\d+(?![A-Za-z0-9])/gi;

export function extractClosingTokens(text: string): { phones: Map<string, string>; codes: Map<string, string>; broken: string[] } {
  // "628133142807.0" (angka Excel yang ditempel apa adanya) -> "628133142807".
  let rest = text.replace(/(\d)\.0(?![\d])/g, '$1');
  const broken = [...new Set(rest.match(SCIENTIFIC_RE) ?? [])];
  rest = rest.replace(SCIENTIFIC_RE, ' ');

  const phones = new Map<string, string>(); // no. HP normal -> isian asli
  rest = rest.replace(PHONE_RE, (m) => {
    const phone = normalizePhone(m);
    if (!phone) return m; // bukan no. HP yang valid: biarkan, mungkin resi / kode
    if (!phones.has(phone)) phones.set(phone, m.trim());
    return ' ';
  });
  const codes = new Map<string, string>(); // kode (huruf besar) -> isian asli
  for (const m of rest.match(CODE_RE) ?? []) if (!codes.has(m.toUpperCase())) codes.set(m.toUpperCase(), m);
  return { phones, codes, broken };
}

interface CodeRow {
  kode: string;
  resi: string;
  phone: string | null;
  date: string;
  channel: string;
  cancelled: boolean;
}

/** Cari order di data_transaksi untuk kode booking / resi yang bukan order closing kampanye. */
async function lookupCodes(codes: string[]): Promise<Map<string, CodeRow>> {
  const out = new Map<string, CodeRow>();
  if (!codes.length) return out;
  const [rows] = await sourcePool.query<RowDataPacket[]>(
    `SELECT kode_booking, resi, contack, time_stamp, tanggal_proses, LEFT(keterangan, 60) AS ket, tipe_pembayaran, adv, ro, LEFT(status, 60) AS status
       FROM data_transaksi
      WHERE kode_booking IN (?) OR resi IN (?)`,
    [codes, codes],
  );
  for (const r of rows) {
    const date = [r.time_stamp, r.tanggal_proses].map((v) => (typeof v === 'string' && !v.startsWith('0000') ? v.slice(0, 10) : '')).find(Boolean) ?? '';
    const row: CodeRow = {
      kode: String(r.kode_booking ?? ''),
      resi: String(r.resi ?? ''),
      phone: normalizePhone(r.contack),
      date,
      channel: classifyChannel(r.ket, r.tipe_pembayaran, r.adv, r.ro),
      cancelled: isCancelled(r.status),
    };
    for (const key of [row.kode.toUpperCase(), row.resi.toUpperCase()]) if (key && !out.has(key)) out.set(key, row);
  }
  return out;
}

/**
 * Cocokkan isian rekap tim dengan closing kampanye. Customer cocok bila no. HP-nya, atau no. HP di order kode booking / resi
 * yang ditempel, adalah customer kampanye yang closing.
 */
export async function matchTeamClosing(ds: Dataset, campaign: Campaign, progress: CampaignProgress, text: string): Promise<MatchResult> {
  const { phones, codes, broken } = extractClosingTokens(text);
  const memberByPhone = new Map(progress.members.map((m) => [m.phone, m]));
  const closedByBooking = new Map<string, MemberResult>();
  for (const m of progress.members) for (const o of m.closingOrders) closedByBooking.set(o.id.toUpperCase(), m);

  const segment = SEGMENT_BY_ID[campaign.segment]?.label ?? campaign.segment;
  const inPeriod = (date: string) => date >= campaign.mulai && (!campaign.selesai || date <= campaign.selesai);

  /** Alasan customer (no. HP) tidak dihitung closing kampanye ini. */
  const phoneReason = (phone: string): string => {
    const m = memberByPhone.get(phone);
    if (!m) {
      const order = (ds.ordersByPhone.get(phone) ?? []).find((o) => inPeriod(o.date));
      return order
        ? `Bukan customer di daftar kampanye (segmen ${segment} per ${campaign.snapshotDate}); ordernya ${order.date} tidak dihitung kampanye ini`
        : `Bukan customer di daftar kampanye (segmen ${segment} per ${campaign.snapshotDate})`;
    }
    if (isBoughtBefore(m)) {
      const o = m.boughtBefore!;
      return o.date < campaign.mulai
        ? `Sudah beli lagi ${o.date}, sebelum kampanye mulai`
        : `Beli produk lain (${PRODUCT_LABEL[o.product]}) ${o.date}, bukan produk kampanye`;
    }
    const retur = (ds.returnsByPhone.get(phone) ?? []).find((o) => inPeriod(o.date));
    if (retur) return `Order ${retur.date} ${retur.kind.toLowerCase()} (tidak dihitung closing)`;
    const after = campaign.selesai ? (ds.ordersByPhone.get(phone) ?? []).find((o) => o.date > campaign.selesai!) : undefined;
    if (after) return `Order ${after.date}, setelah kampanye selesai`;
    return 'Belum ada order sukses di data selama kampanye (cek no. HP, atau data order belum diupload)';
  };

  const matched = new Set<string>();
  const unmatched: UnmatchedEntry[] = broken.map((token) => ({
    token,
    reason: 'Angka rusak oleh Excel (format E+): ubah kolom jadi teks / Plain text lalu copy ulang',
  }));

  for (const [phone, token] of [...phones].slice(0, MAX_TOKENS)) {
    if (memberByPhone.get(phone)?.closingDate) matched.add(phone);
    else unmatched.push({ token, reason: phoneReason(phone) });
  }

  const codeList = [...codes.keys()].slice(0, MAX_TOKENS);
  const unknown = codeList.filter((c) => !closedByBooking.has(c));
  const found = await lookupCodes(unknown);
  for (const code of codeList) {
    const token = codes.get(code)!;
    const closed = closedByBooking.get(code);
    if (closed) {
      matched.add(closed.phone);
      continue;
    }
    const row = found.get(code);
    let reason: string;
    if (!row) reason = 'Kode booking / resi tidak ditemukan di data transaksi (cek penulisan, atau data belum diupload)';
    else if (isMarketplace(row.channel)) reason = `Order marketplace / data MP (${row.channel}), bukan data CRM`;
    else if (row.cancelled) reason = `Order ${row.date} batal`;
    else if (row.resi && ds.failedDeliveries.has(row.resi)) reason = `Order ${row.date} ${ds.failedDeliveries.get(row.resi)!.kind.toLowerCase()} (tidak dihitung closing)`;
    else if (!row.phone) reason = 'No. HP di order ini kosong / tidak valid, jadi tidak bisa dicocokkan dengan customer';
    else if (memberByPhone.get(row.phone)?.closingDate) {
      // Order lain dari customer yang sudah closing (mis. resi order kedua): customer-nya tetap dihitung cocok.
      matched.add(row.phone);
      continue;
    } else if (!inPeriod(row.date)) reason = `Order ${row.date} di luar periode kampanye`;
    else reason = phoneReason(row.phone);
    unmatched.push({ token, reason });
  }

  return { matched: [...matched], unmatched, tokens: phones.size + codes.size + broken.length };
}
