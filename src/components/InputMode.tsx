'use client';

import { createContext, useContext, useEffect, useState, useTransition } from 'react';
import { installSheetKeys } from '@/lib/gridNav';
import { PenLine, Table2 } from 'lucide-react';
import { setMyInputMode } from '@/app/(crm)/actions';

export type InputMode = 'excel' | 'crud';

const Ctx = createContext<{ mode: InputMode; setMode: (m: InputMode) => void; canSwitch: boolean }>({ mode: 'excel', setMode: () => {}, canSwitch: false });

/**
 * Mode input tabel yang berlaku untuk user yang login (diatur Super Admin). `canSwitch` = boleh mengganti cepat dari
 * tabel (hanya Super Admin).
 */
export function InputModeProvider({ initial, canSwitch, children }: { initial: InputMode; canSwitch: boolean; children: React.ReactNode }) {
  const [mode, setLocal] = useState<InputMode>(initial);
  // Nilai dari server berubah (mis. diganti di Akun Saya / default admin): ikut berganti.
  const [lastInitial, setLastInitial] = useState(initial);
  if (initial !== lastInitial) {
    setLastInitial(initial);
    setLocal(initial);
  }
  // Navigasi keyboard ala Excel di semua tabel isian (Tab, Shift+Tab, panah kiri / kanan), lihat lib/gridNav.ts.
  useEffect(() => installSheetKeys(), []);
  const [, start] = useTransition();
  const setMode = (m: InputMode) => {
    setLocal(m); // langsung berganti, disimpan di belakang
    start(async () => {
      await setMyInputMode(m);
    });
  };
  return <Ctx.Provider value={{ mode, setMode, canSwitch }}>{children}</Ctx.Provider>;
}

export const useInputMode = () => useContext(Ctx);

/** Tombol cepat di pojok tabel: Excel (ketik langsung) / Form (Tambah, Edit, Hapus). Hanya tampil untuk Super Admin. */
export function InputModeToggle() {
  const { mode, setMode, canSwitch } = useInputMode();
  if (!canSwitch) return null;
  return (
    <div className="mode-toggle" role="group" aria-label="Mode input tabel">
      <button type="button" className={mode === 'excel' ? 'active' : undefined} aria-pressed={mode === 'excel'} title="Ketik langsung di tabel seperti Excel" onClick={() => setMode('excel')}>
        <Table2 size={14} /> Excel
      </button>
      <button type="button" className={mode === 'crud' ? 'active' : undefined} aria-pressed={mode === 'crud'} title="Tambah / Edit / Hapus lewat form" onClick={() => setMode('crud')}>
        <PenLine size={14} /> Form
      </button>
    </div>
  );
}
