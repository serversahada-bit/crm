// Kategori biaya CRM manual. Aman dipakai di browser; akses database ada di biayaLain.ts.

/** Cashback belum tercatat di data transaksi, jadi sementara diisi manual. */
export const COST_CATEGORIES = ['Qontak', 'Toples', 'Gelas', 'Google Drive', 'Pulsa', 'Cashback', 'Lain-lain'] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];

export function isCostCategory(v: string): v is CostCategory {
  return (COST_CATEGORIES as readonly string[]).includes(v);
}
