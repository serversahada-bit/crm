'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BellRing,
  CalendarRange,
  ClipboardList,
  Coins,
  Gauge,
  Grid3x3,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  MessageCircle,
  PackageX,
  Receipt,
  Send,
  Shuffle,
  Smartphone,
  Target,
  TicketPercent,
  TrendingUp,
  UserCog,
  Users,
} from 'lucide-react';

const NAV_GROUPS = {
  main: [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/customers', label: 'Data Customer', icon: Users },
    { href: '/transaksi', label: 'Riwayat Transaksi', icon: Receipt },
    { href: '/rfm', label: 'Analisa RFM', icon: Grid3x3 },
    { href: '/cohort', label: 'Analisa Cohort', icon: BarChart3 },
    { href: '/reminder', label: 'Reminder RO', icon: BellRing },
    { href: '/kampanye', label: 'Kampanye Treatment', icon: Target },
    { href: '/retur', label: 'Customer Retur', icon: PackageX },
  ],
  // Halaman tim CRM (dulu Google Sheet): sebagian diisi tim, sebagian otomatis dari data.
  input: [
    { href: '/aktivitas', label: 'Daily Activity', icon: ListChecks },
    { href: '/jadwal-promo', label: 'Jadwal Promo CRM', icon: CalendarRange },
    { href: '/blasting', label: 'Jadwal Blasting', icon: Megaphone },
    { href: '/performa-blast', label: 'Performa Blast CRM', icon: Send },
    { href: '/respon', label: 'Monitoring Respon', icon: MessageCircle },
    { href: '/nomor-wa', label: 'Update Nomor CRM', icon: Smartphone },
    { href: '/promo', label: 'Omset & Promo Harian', icon: TicketPercent },
    { href: '/biaya-crm', label: 'Biaya CRM Harian', icon: Coins },
    { href: '/progres', label: 'Progres CS Harian', icon: ClipboardList },
    { href: '/pertumbuhan-tim', label: 'Pertumbuhan Tim CRM', icon: TrendingUp },
    { href: '/matriks', label: 'Matriks KPI', icon: Gauge },
  ],
  admin: [
    { href: '/pembagian', label: 'Pembagian CRM', icon: Shuffle },
    { href: '/pengguna', label: 'Pengguna', icon: UserCog },
  ],
};

export type NavGroup = keyof typeof NAV_GROUPS;

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function NavLinks({ pathname, group = 'main' }: { pathname?: string | null; group?: NavGroup }) {
  return (
    <ul className="nav-menu">
      {NAV_GROUPS[group].map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link
            href={href}
            className={`nav-link ${isActive(pathname ?? null, href) ? 'active' : ''}`}
            onClick={() => document.body.classList.remove('nav-open')}
          >
            <Icon size={18} />
            <span>{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ActiveNavLinks({ group = 'main' }: { group?: NavGroup }) {
  return <NavLinks pathname={usePathname()} group={group} />;
}
