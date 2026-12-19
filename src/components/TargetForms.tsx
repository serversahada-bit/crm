'use client';

import { useState } from 'react';
import { Target } from 'lucide-react';
import { saveTeamTargetRow } from '@/app/(crm)/pertumbuhan-tim/actions';
import { parseMoney } from '@/lib/promoForm';
import { formatNumber } from '@/utils/formatters';
import { Modal } from './Modal';
import { SheetColumn, SheetGrid } from './SheetGrid';

export interface MemberTarget {
  cs: string;
  label?: string; // nama tampilan, mis. "Target tim (keseluruhan)" untuk baris TIM CRM
  targetAlamat: number | null;
  targetBox: number | null;
  lastBox: number; // capaian box bulan sebelumnya, sebagai acuan
}

type TargetProps = { tahun: number; bulan: number; bulanLabel: string; prevLabel: string; members: MemberTarget[] };

const fmt = (n: number | null) => (n === null ? '' : formatNumber(n));

/**
 * Target bulanan Tim CRM seperti spreadsheet: satu baris per CS (baris pertama target tim), ketik target alamat & box,
 * tersimpan otomatis per baris. Capaian tetap dihitung otomatis dari data order.
 */
export function TeamTargetSheet({ tahun, bulan, bulanLabel, prevLabel, members }: TargetProps) {
  const columns: SheetColumn[] = [
    { key: 'nama', label: 'CS', width: 220, kind: 'calc', calc: (v) => <strong className="target-name">{v.nama}</strong> },
    { key: 'alamat', label: 'Target alamat', width: 130, kind: 'num' },
    { key: 'box', label: 'Target box', width: 130, kind: 'num' },
    { key: 'lalu', label: `Box ${prevLabel}`, width: 110, kind: 'calc', calc: (v) => v.lalu || '-' },
  ];
  // Baris tetap (tidak bisa ditambah / dihapus); id = urutan anggota.
  const records = members.map((m, i) => ({
    id: i + 1,
    values: { nama: m.label ?? m.cs, alamat: fmt(m.targetAlamat), box: fmt(m.targetBox), lalu: m.lastBox ? formatNumber(m.lastBox) : '' },
  }));
  return (
    <SheetGrid
      key={`${tahun}-${bulan}`}
      name="target"
      records={records}
      columns={columns}
      defaults={{ nama: '', alamat: '', box: '', lalu: '' }}
      required={[]}
      blankRows={0}
      save={async (id, v) => {
        const m = id ? members[id - 1] : undefined;
        if (!m) return { error: 'Baris tidak dikenal. Muat ulang halaman.' };
        const result = await saveTeamTargetRow(tahun, bulan, m.cs, v.alamat, v.box);
        return result.error ? result : { id: id!, values: { alamat: fmt(v.alamat ? parseMoney(v.alamat) : null), box: fmt(v.box ? parseMoney(v.box) : null) } };
      }}
      title={
        <>
          <strong>
            Target {bulanLabel} {tahun}
          </strong>{' '}
          · ketik langsung, tersimpan otomatis
        </>
      }
      footer={(rows) => {
        const crm = rows.slice(1); // baris pertama = target tim keseluruhan
        const sum = (k: string) => crm.reduce((n, v) => n + parseMoney(v[k] ?? ''), 0);
        return { nama: 'Jumlah per CRM', alamat: formatNumber(sum('alamat')), box: formatNumber(sum('box')), lalu: formatNumber(sum('lalu')) };
      }}
      help="Capaian alamat & box dihitung otomatis dari order CRM tiap CS; yang diisi hanya targetnya. Target tim boleh dikosongkan (otomatis jumlah target per CRM). Hapus isi sel untuk menghapus target."
    />
  );
}

/** Tombol yang membuka tabel target yang sama di popup (dipakai di halaman lain, mis. Matriks KPI). */
export function TeamTargetButton(props: TargetProps) {
  const [open, setOpen] = useState(false);
  const filled = props.members.some((m) => m.targetAlamat !== null || m.targetBox !== null);
  return (
    <>
      <button type="button" className={filled ? 'btn-ghost' : 'btn-primary-gradient'} onClick={() => setOpen(true)}>
        <Target size={15} /> {filled ? `Ubah target ${props.bulanLabel}` : `Isi target ${props.bulanLabel}`}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Target Tim CRM · ${props.bulanLabel} ${props.tahun}`}>
        {open && <TeamTargetSheet {...props} />}
      </Modal>
    </>
  );
}
