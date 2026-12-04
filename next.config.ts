import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Upload file Excel (Jadwal Promo, Matriks KPI) lewat Server Action; bawaan Next.js hanya 1 MB.
    serverActions: { bodySizeLimit: '5mb' },
  },
};

export default nextConfig;
