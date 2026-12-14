import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    // Menu Biaya CRM Harian dihapus: voucher ongkir, biaya penanganan, free produk & hadiah ada di Omset & Promo Harian.
    return [{ source: '/biaya-crm', destination: '/promo', permanent: false }];
  },
  experimental: {
    // Upload file Excel (Jadwal Promo, Matriks KPI) lewat Server Action; bawaan Next.js hanya 1 MB.
    serverActions: { bodySizeLimit: '5mb' },
  },
};

export default nextConfig;
