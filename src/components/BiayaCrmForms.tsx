'use client';

import { useActionState, useState } from 'react';
import { Plus } from 'lucide-react';
import { addCostAction } from '@/app/(crm)/biaya-crm/actions';
import { COST_CATEGORIES } from '@/lib/biayaLainForm';
import { FormMessage, SubmitButton } from './AuthForms';
import { Modal } from './Modal';

/** Tombol + popup untuk mencatat biaya di luar data transaksi (Qontak, toples, gelas, dll.). */
export function AddCostButton({ defaultTanggal }: { defaultTanggal: string }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-primary-gradient"
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <Plus size={15} /> Catat Biaya Lain
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Catat Biaya Lain">
        <AddCostForm key={key} defaultTanggal={defaultTanggal} />
      </Modal>
    </>
  );
}

function AddCostForm({ defaultTanggal }: { defaultTanggal: string }) {
  const [state, action] = useActionState(addCostAction, undefined);
  return (
    // key berubah setelah sukses: isian kosong lagi untuk biaya berikutnya
    <form action={action} className="auth-form" key={state?.ok}>
      <p className="muted-small">
        Voucher / diskon ongkir, free produk, dan hadiah sudah dihitung otomatis dari data transaksi. Catat di sini hanya biaya lain di luar itu.
      </p>
      <div className="form-row">
        <label className="field">
          <span>Tanggal</span>
          <input className="input-text" type="date" name="tanggal" defaultValue={defaultTanggal} required />
        </label>
        <label className="field">
          <span>Kategori</span>
          <select className="dropdown-select" name="kategori" defaultValue="Qontak">
            {COST_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span>Jumlah (Rp)</span>
        <input className="input-text" name="jumlah" inputMode="numeric" placeholder="mis. 1.500.000" required />
      </label>
      <label className="field">
        <span>Keterangan</span>
        <input className="input-text" name="keterangan" placeholder="mis. Langganan Qontak Desember, 200 toples Madiun" />
      </label>
      <FormMessage state={state} />
      <SubmitButton pending="Menyimpan...">Simpan</SubmitButton>
    </form>
  );
}
