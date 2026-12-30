'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BellRing,
  CalendarRange,
  FileText,
  ChevronDown,
  ClipboardList,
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

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** Sub menu, tampil di bawah menu induk saat halaman induk sedang dibuka. */
  children?: { href: string; label: string; exact?: boolean; admin?: boolean }[];
  /** Hanya untuk Admin / SPV / Koordinator. */
  admin?: boolean;
};

const NAV_GROUPS: Record<'main' | 'input' | 'admin', NavItem[]> = {
  // Menu: hanya menampilkan data (filter / export / WhatsApp), tidak ada isian yang disimpan.
  main: [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    {
      href: '/customers',
      label: 'Data Customer',
      icon: Users,
      children: [
        { href: '/customers', label: 'Semua Customer', exact: true },
        { href: '/customers/top', label: 'Top Customer' },
      ],
    },
    { href: '/transaksi', label: 'Riwayat Transaksi', icon: Receipt },
    { href: '/rfm', label: 'Analisa RFM', icon: Grid3x3 },
    { href: '/cohort', label: 'Analisa Cohort', icon: BarChart3 },
    { href: '/reminder', label: 'Reminder RO', icon: BellRing },
    { href: '/performa-blast', label: 'Performa Blast CRM', icon: Send },
    { href: '/promo', label: 'Omset & Promo Harian', icon: TicketPercent },
    { href: '/progres', label: 'Progres CS Harian', icon: ClipboardList },
  ],
  // Tim CRM: menu yang ada isian datanya; sub menu rekapnya ikut di sini bersama halaman isiannya.
  input: [
    {
      href: '/aktivitas',
      label: 'Daily Activity',
      icon: ListChecks,
      children: [
        { href: '/aktivitas', label: 'Lembar Kerja', exact: true },
        { href: '/aktivitas/isi', label: 'Isi Aktivitas' },
        { href: '/aktivitas/rekap', label: 'Rekap' },
      ],
    },
    {
      href: '/jadwal-promo',
      label: 'Jadwal Promo CRM',
      icon: CalendarRange,
      children: [
        { href: '/jadwal-promo', label: 'Kalender', exact: true },
        { href: '/jadwal-promo/tabel', label: 'Tabel Jadwal' },
        { href: '/jadwal-promo/rekap', label: 'Rekap Capaian' },
      ],
    },
    {
      href: '/blasting',
      label: 'Jadwal Blasting',
      icon: Megaphone,
      children: [
        { href: '/blasting', label: 'Isi Blast', exact: true },
        { href: '/blasting/rekap', label: 'Rekap per CS' },
        { href: '/blasting/riwayat', label: 'Riwayat per Data' },
      ],
    },
    {
      href: '/respon',
      label: 'Monitoring Respon',
      icon: MessageCircle,
      children: [
        { href: '/respon', label: 'Isi Respon', exact: true },
        { href: '/respon/rekap', label: 'Rekap per CS' },
      ],
    },
    {
      href: '/nomor-wa',
      label: 'Update Nomor CRM',
      icon: Smartphone,
      children: [
        { href: '/nomor-wa', label: 'Status Harian', exact: true },
        { href: '/nomor-wa/ringkasan', label: 'Status per Nomor' },
      ],
    },
    { href: '/kampanye', label: 'Kampanye Treatment', icon: Target },
    { href: '/retur', label: 'Customer Retur', icon: PackageX },
    {
      href: '/pertumbuhan-tim',
      label: 'Pertumbuhan Tim CRM',
      icon: TrendingUp,
      children: [
        { href: '/pertumbuhan-tim', label: 'Laporan', exact: true },
        { href: '/pertumbuhan-tim/target', label: 'Isi Target', admin: true },
      ],
    },
    {
      href: '/matriks',
      label: 'Matriks KPI',
      icon: Gauge,
      admin: true,
      children: [
        { href: '/matriks', label: 'Isi Matriks', exact: true },
        { href: '/matriks/target', label: 'Target & Capaian' },
      ],
    },
  ],
  admin: [
    {
      href: '/data-final',
      label: 'Data Final (CEO)',
      icon: FileText,
      children: [
        { href: '/data-final', label: 'Mingguan', exact: true },
        { href: '/data-final/bulanan', label: 'Bulanan' },
        { href: '/data-final/rentang', label: 'Rentang Tanggal' },
      ],
    },
    { href: '/pembagian', label: 'Pembagian CRM', icon: Shuffle },
    { href: '/pengguna', label: 'Pengguna', icon: UserCog },
  ],
};

export type NavGroup = keyof typeof NAV_GROUPS;

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

const closeNav = () => document.body.classList.remove('nav-open');

export function NavLinks({ pathname, group = 'main', isAdmin = false }: { pathname?: string | null; group?: NavGroup; isAdmin?: boolean }) {
  const path = pathname ?? null;
  return (
    <ul className="nav-menu">
      {NAV_GROUPS[group].filter((it) => isAdmin || !it.admin).map(({ href, label, icon: Icon, children: allChildren }) => {
        const children = allChildren?.filter((c) => isAdmin || !c.admin);
        const active = isActive(path, href);
        const childActive = (c: { href: string; exact?: boolean }) => (c.exact ? path === c.href : isActive(path, c.href));
        return (
          <li key={href}>
            <Link href={href} className={`nav-link ${active ? 'active' : ''}${children ? ' has-sub' : ''}`} onClick={closeNav}>
              <Icon size={18} />
              <span>{label}</span>
              {children && <ChevronDown size={15} className={`nav-chevron${active ? ' open' : ''}`} />}
            </Link>
            {children && active && (
              <ul className="nav-sub">
                {children.map((c) => (
                  <li key={c.href}>
                    <Link href={c.href} className={`nav-sub-link${childActive(c) ? ' active' : ''}`} aria-current={childActive(c) ? 'page' : undefined} onClick={closeNav}>
                      {c.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ActiveNavLinks({ group = 'main', isAdmin = false }: { group?: NavGroup; isAdmin?: boolean }) {
  return <NavLinks pathname={usePathname()} group={group} isAdmin={isAdmin} />;
}
