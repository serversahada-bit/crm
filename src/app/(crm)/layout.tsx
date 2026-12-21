import { Suspense } from "react";
import Image from "next/image";
import { RefreshCw } from "lucide-react";
import sahadaMark from "@/assets/brand/sahada-mark.png";
import { ActiveNavLinks, NavLinks } from "@/components/NavLinks";
import { MobileNavToggle, NavBackdrop, ThemeToggle } from "@/components/ShellControls";
import { DataFreshness } from "@/components/DataFreshness";
import { AdminNav, UserMenu } from "@/components/UserMenu";
import { reloadData } from "./actions";
import { getCurrentUser } from "@/lib/auth";
import { inputModeFor } from "@/lib/settings";
import { InputModeProvider } from "@/components/InputMode";
import { LoadingBlock } from "@/components/ui";
import { isAdminRole } from "@/lib/roles";

/** Mode input tabel (Excel / Form) user yang login, dibagikan ke semua tabel isian di halaman. */
async function WithInputMode({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const mode = user ? (await inputModeFor(user.id)).mode : "excel";
  return (
    <InputModeProvider initial={mode} canSwitch={user?.role === "superadmin"}>
      {children}
    </InputModeProvider>
  );
}

/** Menu Tim CRM; Matriks KPI & Isi Target hanya tampil untuk Admin / SPV / Koordinator. */
async function TeamNav() {
  const user = await getCurrentUser();
  return <ActiveNavLinks group="input" isAdmin={isAdminRole(user?.role)} />;
}

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand-wrapper">
            <Image src={sahadaMark} alt="Logo PT Sahada Laku Utama" className="brand-logo" width={40} height={40} priority />
            <div className="brand-text">
              <span className="brand-name">CRM PTSLU</span>
              <span className="brand-badge">PT Sahada Laku Utama</span>
            </div>
          </div>
        </div>
        <div className="sidebar-content">
          <div>
            <div className="nav-section-title">Menu</div>
            <Suspense fallback={<NavLinks />}>
              <ActiveNavLinks />
            </Suspense>
          </div>
          <div>
            <div className="nav-section-title">Tim CRM</div>
            <Suspense fallback={<NavLinks group="input" />}>
              <TeamNav />
            </Suspense>
          </div>
          <Suspense fallback={null}>
            <AdminNav />
          </Suspense>
        </div>
        <div className="sidebar-footer stacked">
          <Suspense fallback={null}>
            <DataFreshness />
          </Suspense>
        </div>
      </aside>
      <NavBackdrop />

      <main className="main-content">
        <header className="top-navbar">
          <div className="navbar-left">
            <MobileNavToggle />
          </div>
          <div className="navbar-right">
            <form action={reloadData}>
              <button className="btn-ghost" type="submit" title="Muat ulang data dari database">
                <RefreshCw size={15} />
                <span>Muat ulang data</span>
              </button>
            </form>
            <ThemeToggle />
            {/* Akun (nama, peran, keluar) di pojok kanan atas */}
            <Suspense fallback={null}>
              <UserMenu />
            </Suspense>
          </div>
        </header>
        <div className="page-body">
          <Suspense fallback={<LoadingBlock label="Memuat..." />}>
            <WithInputMode>{children}</WithInputMode>
          </Suspense>
        </div>
      </main>
    </div>
  );
}
