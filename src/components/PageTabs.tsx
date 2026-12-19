import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

export interface PageTab {
  href: string;
  label: string;
  icon?: LucideIcon;
}

/**
 * Tab sub menu di atas halaman (sama dengan sub menu di sidebar). `query` (mis. "bulan=2026-12") ikut dibawa saat pindah tab,
 * `children` tampil di kanan (mis. pilihan bulan).
 */
export function PageTabs({ tabs, active, query, children }: { tabs: readonly PageTab[]; active: string; query?: string; children?: React.ReactNode }) {
  return (
    <div className="subnav-bar">
      <nav className="tab-switcher" aria-label="Sub menu">
        {tabs.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={query ? `${href}?${query}` : href}
            className={`tab-btn${href === active ? ' active' : ''}`}
            aria-current={href === active ? 'page' : undefined}
          >
            {Icon && <Icon size={15} />} {label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
