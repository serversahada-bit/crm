// Isi sheet Excel untuk data input harian (Omset & Promo, Biaya CRM, Progres CS, Jadwal Blasting, Monitoring Respon, Nomor CRM, Daily Activity).
// Dipakai tombol Export di tiap halaman, supaya kolomnya ada di satu tempat.
import { AktivitasRecord, dotTime } from './aktivitasForm';
import { BIAYA_FIELDS, BiayaRecord, biayaTotal, ONGKIR_SHARE, ongkirShare } from './biayaCrmForm';
import { blastProductLabel, BlastRecord, deliveryRate } from './blastingForm';
import { JadwalPromoRecord, jpProductLabel, promoUpsell } from './jadwalPromoForm';
import { divisiLabel, MatriksRecord } from './matriksForm';
import { nomorProductLabel, NomorRecord } from './nomorWaForm';
import { bulanLabel, pctCapaian, pctPertumbuhan, PertumbuhanRecord } from './pertumbuhanForm';
import { blastCpa, blastCr, blastUpsell, PerformaRecord, RESULT_FIELDS, SPEND_FIELDS, totalSpend } from './performaBlastForm';
import { conversionRate, progresProductLabel, PROGRES_FIELDS, ProgresRecord, upSell } from './progresForm';
import { PROMO_FIELDS, PROMO_PRODUCTS, PromoRecord } from './promoForm';
import { responProductLabel, ResponRecord } from './responForm';
import type { XlsxColumn, XlsxSheet } from './xlsx';

const EDITED: XlsxColumn[] = [
  { header: 'Diubah Oleh', width: 14 },
  { header: 'Diubah Pada', width: 18 },
];

/** Persen dengan 2 desimal (0,1234 -> 12,34), atau kosong. */
const pct = (ratio: number | null) => (ratio === null ? null : Math.round(ratio * 10000) / 100);
const round2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100);

export function promoSheet(records: PromoRecord[]): XlsxSheet {
  return {
    name: 'Omset & Promo',
    columns: [{ header: 'Tanggal', width: 12 }, { header: 'Produk', width: 18 }, ...PROMO_FIELDS.map((f) => ({ header: f.label, width: 14, money: true })), ...EDITED],
    rows: records.map((r) => [
      r.tanggal,
      PROMO_PRODUCTS.find((p) => p.code === r.produk)?.label,
      ...PROMO_FIELDS.map((f) => r.values[f.key]),
      r.by,
      r.at,
    ]),
  };
}

export function biayaSheet(records: BiayaRecord[]): XlsxSheet {
  return {
    name: 'Biaya CRM',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Keterangan', width: 30 },
      ...BIAYA_FIELDS.map((f) => ({ header: f.label, width: 14, money: true })),
      { header: `${Math.round(ONGKIR_SHARE * 100)}% Ongkir`, width: 14, money: true },
      { header: 'Total', width: 14, money: true },
      ...EDITED,
    ],
    rows: records.map((r) => [r.tanggal, r.keterangan, ...BIAYA_FIELDS.map((f) => r.values[f.key]), ongkirShare(r.values), biayaTotal(r.values), r.by, r.at]),
  };
}

export function progresSheet(records: ProgresRecord[]): XlsxSheet {
  return {
    name: 'Progres CS',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Tim', width: 8 },
      { header: 'Nama CS', width: 16 },
      { header: 'Produk', width: 18 },
      ...PROGRES_FIELDS.map((f) => ({ header: f.label, width: 10, money: true })),
      { header: 'CR (%)', width: 10 },
      { header: 'Up Sell', width: 10 },
      ...EDITED,
    ],
    rows: records.map((r) => [
      r.tanggal,
      r.tim,
      r.nama,
      progresProductLabel(r.produk),
      ...PROGRES_FIELDS.map((f) => r.values[f.key]),
      pct(conversionRate(r.values)),
      round2(upSell(r.values)),
      r.by,
      r.at,
    ]),
  };
}

export function blastingSheet(records: BlastRecord[]): XlsxSheet {
  return {
    name: 'Jadwal Blasting',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Nama CS', width: 14 },
      { header: 'Tipe Blasting', width: 13 },
      { header: 'Ritme', width: 16 },
      { header: 'Produk', width: 18 },
      { header: 'Data', width: 28 },
      { header: 'Mulai Blast', width: 11 },
      { header: 'Selesai Blast', width: 11 },
      { header: 'Jumlah Data', width: 12, money: true },
      { header: 'Data Ter-Blast', width: 13, money: true },
      { header: 'Terkirim (%)', width: 12 },
      { header: 'Nomor WA', width: 16 },
      { header: 'Feedback', width: 30 },
      ...EDITED,
    ],
    rows: records.map((r) => [
      r.tanggal,
      r.cs,
      r.tipe,
      r.ritme,
      blastProductLabel(r.produk),
      r.data,
      r.mulai,
      r.selesai,
      r.jumlah,
      r.terblast,
      pct(deliveryRate(r)),
      r.nomorWa,
      r.feedback,
      r.by,
      r.at,
    ]),
  };
}

export function responSheet(records: ResponRecord[]): XlsxSheet {
  return {
    name: 'Monitoring Respon',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Nama CS', width: 12 },
      { header: 'Nama Customer', width: 22 },
      { header: 'Nomor Customer', width: 16 },
      { header: 'Produk', width: 15 },
      { header: 'Kategori Chat', width: 14 },
      { header: 'Kendala', width: 40 },
      { header: 'Rekomendasi Aksi', width: 18 },
      { header: 'Autotext', width: 22 },
      { header: 'Tagih Hasil', width: 11 },
      { header: 'Hasil', width: 30 },
      ...EDITED,
    ],
    rows: records.map((r) => [
      r.tanggal,
      r.cs,
      r.nama,
      r.nomor,
      responProductLabel(r.produk),
      r.kategori,
      r.kendala,
      r.aksi,
      r.autotext,
      r.ditagih ? 'Sudah' : 'Belum',
      r.hasil,
      r.by,
      r.at,
    ]),
  };
}


export function nomorSheet(records: NomorRecord[]): XlsxSheet {
  return {
    name: 'Update Nomor CRM',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Nomor', width: 16 },
      { header: 'CS', width: 12 },
      { header: 'Status', width: 12 },
      { header: 'Metode', width: 12 },
      { header: 'Jenis Data', width: 18 },
      { header: 'Produk', width: 16 },
      { header: 'Jumlah', width: 16 },
      { header: 'Catatan', width: 30 },
      ...EDITED,
    ],
    rows: records.map((r) => [r.tanggal, r.nomor, r.cs, r.status, r.metode, r.jenisData, nomorProductLabel(r.produk), r.jumlah, r.catatan, r.by, r.at]),
  };
}

export function aktivitasSheet(records: AktivitasRecord[]): XlsxSheet {
  return {
    name: 'Daily Activity',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Nama', width: 14 },
      { header: 'Posisi', width: 13 },
      { header: 'Aktivitas', width: 45 },
      { header: 'Status', width: 12 },
      { header: 'Mulai', width: 8 },
      { header: 'Selesai', width: 8 },
      { header: 'Remarks', width: 45 },
      { header: 'Feedback', width: 30 },
      ...EDITED,
    ],
    rows: records.map((r) => [r.tanggal, r.nama, r.posisi, r.aktivitas, r.status, dotTime(r.mulai), dotTime(r.selesai), r.remarks, r.feedback, r.by, r.at]),
  };
}

export function jadwalPromoSheet(records: JadwalPromoRecord[]): XlsxSheet {
  return {
    name: 'Jadwal Promo CRM',
    columns: [
      { header: 'Bulan', width: 9 },
      { header: 'Tanggal Mulai Blast', width: 14 },
      { header: 'Produk', width: 18 },
      { header: 'Jenis/Hadiah Promo', width: 45 },
      { header: 'Program', width: 18 },
      { header: 'Peruntukan', width: 30 },
      { header: 'Data Bulan', width: 16 },
      { header: 'Keterangan', width: 25 },
      { header: 'Jadwal Order Desain & CW', width: 18 },
      { header: 'Jumlah Bonus', width: 11, money: true },
      { header: 'Sisa Bonus', width: 11, money: true },
      { header: 'Capaian Alamat', width: 12, money: true },
      { header: 'Capaian Box', width: 12, money: true },
      { header: 'Up Sell', width: 9 },
      { header: 'Value Creation', width: 28 },
      { header: 'Evaluasi', width: 30 },
      ...EDITED,
    ],
    rows: records.map((r) => [
      r.bulan,
      r.tanggal || 'All day',
      jpProductLabel(r.produk),
      r.promo,
      r.program,
      r.peruntukan,
      r.dataBulan,
      r.keterangan,
      r.jadwalDesain,
      r.jumlahBonus,
      r.sisaBonus,
      r.alamat,
      r.box,
      round2(promoUpsell(r)),
      r.valueCreation.join(', '),
      r.evaluasi,
      r.by,
      r.at,
    ]),
  };
}

export function performaSheet(records: PerformaRecord[]): XlsxSheet {
  return {
    name: 'Performa Blast CRM',
    columns: [
      { header: 'Tanggal', width: 12 },
      { header: 'Produk', width: 18 },
      ...SPEND_FIELDS.map((f) => ({ header: f.label, width: 13, money: true })),
      { header: 'Total Spend', width: 14, money: true },
      ...RESULT_FIELDS.map((f) => ({ header: f.label, width: f.key === 'omset' ? 14 : 9, money: true })),
      { header: 'CR (%)', width: 9 },
      { header: 'Up Sell', width: 9 },
      { header: 'CPA (%)', width: 9 },
      { header: 'Catatan', width: 25 },
      ...EDITED,
    ],
    rows: records.map((r) => [
      r.tanggal,
      jpProductLabel(r.produk),
      ...SPEND_FIELDS.map((f) => r.values[f.key]),
      totalSpend(r.values),
      ...RESULT_FIELDS.map((f) => r.values[f.key]),
      pct(blastCr(r.values)),
      round2(blastUpsell(r.values)),
      pct(blastCpa(r.values)),
      r.catatan,
      r.by,
      r.at,
    ]),
  };
}

export function pertumbuhanSheet(records: PertumbuhanRecord[], tahun: number): XlsxSheet {
  const prevOf = (r: PertumbuhanRecord) =>
    records.find((x) => x.cs === r.cs && (r.bulan === 1 ? x.tahun === r.tahun - 1 && x.bulan === 12 : x.tahun === r.tahun && x.bulan === r.bulan - 1));
  return {
    name: `Pertumbuhan Tim ${tahun}`,
    columns: [
      { header: 'Tahun', width: 7 },
      { header: 'Bulan', width: 11 },
      { header: 'CS', width: 14 },
      { header: 'Target Alamat', width: 12, money: true },
      { header: 'Target Box', width: 11, money: true },
      { header: 'Capaian Alamat', width: 12, money: true },
      { header: 'Capaian Box', width: 11, money: true },
      { header: '% Capaian', width: 10 },
      { header: '% Pertumbuhan', width: 12 },
      { header: 'CR RO 0', width: 9 },
      { header: 'CR RO 1', width: 9 },
      { header: 'Up Selling', width: 10 },
      { header: 'Catatan', width: 25 },
      ...EDITED,
    ],
    rows: records
      .filter((r) => r.tahun === tahun)
      .map((r) => [
        r.tahun,
        bulanLabel(r.bulan),
        r.cs,
        r.targetAlamat,
        r.targetBox,
        r.capaianAlamat,
        r.capaianBox,
        pct(pctCapaian(r)),
        pct(pctPertumbuhan(r, prevOf(r))),
        r.crRo0,
        r.crRo1,
        r.upselling,
        r.catatan,
        r.by,
        r.at,
      ]),
  };
}

/** Matriks KPI: satu sheet per divisi yang ada datanya. */
export function matriksSheets(records: MatriksRecord[]): XlsxSheet[] {
  const divisions = [...new Set(records.map((r) => r.divisi))];
  const sheets = divisions.map((d) => ({
    name: divisiLabel(d),
    columns: [
      { header: 'No', width: 5 },
      { header: 'Matriks', width: 35 },
      { header: 'Norm', width: 18 },
      { header: 'Result', width: 18 },
      { header: 'Argument', width: 45 },
      { header: 'Koreksi', width: 45 },
      ...EDITED,
    ],
    rows: records.filter((r) => r.divisi === d).map((r) => [r.urutan, r.matriks, r.norm, r.result, r.argument, r.koreksi, r.by, r.at]),
  }));
  return sheets.length ? sheets : [{ name: 'Matriks', columns: [{ header: 'Belum ada matriks bulan ini', width: 40 }], rows: [] }];
}
