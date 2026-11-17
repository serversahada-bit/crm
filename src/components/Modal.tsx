'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** Popup memakai <dialog> bawaan browser: Esc dan klik di luar kotak menutupnya. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="modal"
      onClose={onClose}
      // klik di luar kotak (area backdrop) menutup popup
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-head">
        <h3>{title}</h3>
        <button type="button" className="icon-link" onClick={onClose} aria-label="Tutup">
          <X size={18} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
