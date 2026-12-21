'use client';

import { useRouter } from 'next/navigation';

/** Dropdown pilihan cepat rentang tanggal (Hari ini, 7 hari, Bulan ini, ...); langsung pindah saat dipilih. */
export function RangePresetSelect({ options, value }: { options: { label: string; href: string }[]; value: string }) {
  const router = useRouter();
  return (
    <select className="dropdown-select" value={value} onChange={(e) => e.currentTarget.value && router.push(e.currentTarget.value)} aria-label="Periode cepat">
      {!value && <option value="">Pilih tanggal sendiri</option>}
      {options.map((o) => (
        <option key={o.label} value={o.href}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
