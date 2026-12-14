'use client';

import { useActionState, useState } from 'react';
import { ArrowRightLeft, UserPlus } from 'lucide-react';
import { addMember, moveCustomersAction, updateMemberAction } from '@/app/(crm)/pembagian/actions';
import type { TeamMember } from '@/lib/pembagian';
import { ROUTE_PRODUCTS, WILAYAH } from '@/lib/pembagianRules';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

/** Tombol "Tambah anggota" yang membuka form di popup. */
export function AddMemberButton({ suggestions }: { suggestions: string[] }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-ghost"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <UserPlus size={15} /> Tambah anggota
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tambah Anggota Tim CRM">
        <p className="muted-small modal-intro">Pakai nama yang sama dengan Nama CS di akun login agar CRM mudah memfilter customer bagiannya.</p>
        <AddMemberForm key={key} suggestions={suggestions} />
      </Modal>
    </>
  );
}

function AddMemberForm({ suggestions }: { suggestions: string[] }) {
  const [state, action] = useActionState(addMember, undefined);
  return (
    // key berubah setelah sukses agar isian form kosong kembali
    <form action={action} className="auth-form" key={state?.ok}>
      <label className="field">
        <span>Nama CRM</span>
        <input className="input-text" name="nama" list="crm-names" placeholder="mis. Indri" required />
        <datalist id="crm-names">
          {suggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Tambah ke tim</SubmitButton>
    </form>
  );
}

/** Popup pengaturan satu anggota: porsi jatah harian, aturan wilayah & produk, cuti / sakit, catatan. */
export function MemberSettingsButton({ member }: { member: TeamMember }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="link"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        Atur
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Atur ${member.nama}`}>
        <MemberSettingsForm key={key} member={member} />
      </Modal>
    </>
  );
}

function MemberSettingsForm({ member }: { member: TeamMember }) {
  const [state, action] = useActionState(updateMemberAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="nama" value={member.nama} />
      <label className="field">
        <span>Porsi jatah harian</span>
        <select className="dropdown-select" name="porsi" defaultValue={String(member.porsi)}>
          <option value="0">×0 · tidak menerima customer baru</option>
          <option value="1">×1 · normal</option>
          <option value="2">×2 · dua kali lipat</option>
          <option value="3">×3</option>
          <option value="4">×4</option>
          <option value="5">×5</option>
        </select>
      </label>
      <p className="muted-small">
        Mis. performa bagus diberi ×2, CRM baru ×1, sedang fokus treatment ×0. Jatah dihitung per hari, jadi setelah cuti tidak ada jatah susulan.
      </p>
      <label className="field">
        <span>Wilayah customer</span>
        <select className="dropdown-select" name="wilayah" defaultValue={member.wilayah}>
          {WILAYAH.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
      </label>
      <fieldset className="task-untuk">
        <legend>Produk order pertama yang diterima (kosong = semua produk)</legend>
        <div className="task-names">
          {ROUTE_PRODUCTS.map((p) => (
            <label key={p.value}>
              <input type="checkbox" name="produk" value={p.value} defaultChecked={member.produk.includes(p.value)} /> {p.label}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="muted-small">
        Customer baru dibagikan ke anggota yang aturannya cocok dengan wilayah & produk order pertamanya. Bila hari itu tidak ada yang cocok (mis.
        cuti), dibagikan ke anggota lain dan ditandai &quot;di luar aturan&quot;.
      </p>
      <div className="form-row">
        <label className="field">
          <span>Cuti / sakit mulai</span>
          <input className="input-text" type="date" name="libur_mulai" defaultValue={member.liburMulai ?? ''} />
        </label>
        <label className="field">
          <span>Sampai (inklusif)</span>
          <input className="input-text" type="date" name="libur_sampai" defaultValue={member.liburSampai ?? ''} />
        </label>
      </div>
      <label className="field">
        <span>Catatan</span>
        <input className="input-text" name="catatan" maxLength={150} defaultValue={member.catatan} placeholder="mis. cuti melahirkan, fokus kampanye Can't Lose" />
      </label>
      <p className="muted-small">Kosongkan kedua tanggal untuk menghapus jadwal cuti.</p>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Simpan</SubmitButton>
    </form>
  );
}

/** Tombol "Pindahkan customer": semua customer CRM ini (anggota atau riwayat) dipindah ke anggota tim lain. */
export function MoveCustomersButton({ from, count, targets }: { from: string; count: number; targets: string[] }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="link"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <ArrowRightLeft size={13} /> Pindahkan customer
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Pindahkan customer ${from}`}>
        <MoveCustomersForm key={key} from={from} count={count} targets={targets} />
      </Modal>
    </>
  );
}

function MoveCustomersForm({ from, count, targets }: { from: string; count: number; targets: string[] }) {
  const [state, action] = useActionState(moveCustomersAction, undefined);
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="from" value={from} />
      <p className="muted-small modal-intro">
        Semua customer yang dipegang <strong>{from}</strong> ({count.toLocaleString('id-ID')} customer) dipindah ke CRM tujuan, mis. untuk
        menggabungkan nama ganda atau serah terima saat CRM diganti. Tanggal dibagikan tetap tercatat.
      </p>
      <label className="field">
        <span>Pindahkan ke</span>
        <select className="dropdown-select" name="to" defaultValue="" required>
          <option value="" disabled>
            Pilih anggota tim
          </option>
          {targets.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <FormMessage state={state} />
      {!state?.ok && <SubmitButton pending="Memindahkan...">Pindahkan {count.toLocaleString('id-ID')} customer</SubmitButton>}
    </form>
  );
}
