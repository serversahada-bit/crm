'use client';

import { useState, useTransition } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { setDefaultInputMode, setMyInputMode, setUserInputMode } from '@/app/(crm)/actions';

type Mode = 'excel' | 'crud';
const LABEL: Record<Mode, { title: string; desc: string }> = {
  excel: { title: 'Excel', desc: 'Ketik langsung di tabel, tersimpan otomatis, bisa tempel dari Google Sheet.' },
  crud: { title: 'Form', desc: 'Tabel hanya dibaca; data ditambah / diubah lewat tombol Tambah, Edit, dan Hapus.' },
};

function Options({ name, value, choices, onPick }: { name: string; value: string; choices: { value: string; title: string; desc: string }[]; onPick: (v: string) => void }) {
  return (
    <div className="mode-options" role="radiogroup">
      {choices.map((c) => (
        <label key={c.value} className={`mode-option${value === c.value ? ' on' : ''}`}>
          <input type="radio" name={name} checked={value === c.value} onChange={() => onPick(c.value)} />
          <span>
            <strong>{c.title}</strong>
            <small>{c.desc}</small>
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * Pengaturan mode input tabel (khusus Super Admin). Tanpa `userId`: akun sendiri + default semua user (Akun Saya).
 * Dengan `userId`: mode khusus user tsb (halaman edit Pengguna), mis. sesuai permintaannya.
 */
export function InputModeSettings({ userMode, defaultMode, userId }: { userMode: Mode | null; defaultMode: Mode; userId?: number }) {
  const isOther = userId !== undefined;
  const [mine, setMine] = useState<string>(userMode ?? '');
  const [def, setDef] = useState<Mode>(defaultMode);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState('');
  const run = (fn: () => Promise<{ error?: string }>, msg: string) =>
    start(async () => {
      const r = await fn();
      setSaved(r.error ?? msg);
    });

  return (
    <div className="mode-settings">
      <Options
        name="mode-saya"
        value={mine}
        choices={[
          { value: '', title: `Ikut default (${LABEL[def].title})`, desc: 'Mengikuti default semua user (diatur di Akun Saya Super Admin).' },
          { value: 'excel', ...LABEL.excel },
          { value: 'crud', ...LABEL.crud },
        ]}
        onPick={(v) => {
          setMine(v);
          run(() => (isOther ? setUserInputMode(userId, v) : setMyInputMode(v)), isOther ? 'Mode input user ini tersimpan.' : 'Mode input untuk akun Anda tersimpan.');
        }}
      />
      {!isOther && (
        <>
          <h4 className="mode-settings-sub">Default untuk semua user</h4>
          <p className="muted-small">Berlaku untuk user yang tidak diatur khusus. Mode per user (sesuai permintaannya) diatur di menu Pengguna → ikon pensil user tsb. User lain tidak bisa mengganti mode sendiri.</p>
          <Options
            name="mode-default"
            value={def}
            choices={(['excel', 'crud'] as Mode[]).map((m) => ({ value: m, ...LABEL[m] }))}
            onPick={(v) => {
              setDef(v as Mode);
              run(() => setDefaultInputMode(v), 'Default mode input semua user tersimpan.');
            }}
          />
        </>
      )}
      {(pending || saved) && (
        <span className="sheet-sync" role="status">
          {pending ? (
            <>
              <Loader2 size={14} className="spin" /> Menyimpan...
            </>
          ) : (
            <>
              <Check size={14} /> {saved}
            </>
          )}
        </span>
      )}
    </div>
  );
}
