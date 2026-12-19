'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { SlidersHorizontal } from 'lucide-react';
import { Modal } from '@/components/Modal';

/**
 * Tombol "Filter" yang membuka popup berisi field filter tambahan.
 * Field di dalam popup tetap bagian dari <form> induknya, jadi ikut terkirim
 * bersama pencarian; popup tertutup sendiri saat form dikirim.
 */
export function FilterPopup({
  count,
  resetHref,
  title = 'Filter',
  children,
}: {
  count: number;
  resetHref: string;
  title?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = ref.current?.closest('form');
    if (!form) return;
    const close = () => setOpen(false);
    form.addEventListener('submit', close);
    return () => form.removeEventListener('submit', close);
  }, []);

  return (
    <div ref={ref} className="filter-popup">
      <button type="button" className={`btn-ghost filter-toggle${count ? ' active' : ''}`} onClick={() => setOpen(true)}>
        <SlidersHorizontal size={15} /> Filter
        {count > 0 && <span className="filter-count">{count}</span>}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <div className="filter-grid">{children}</div>
        <div className="modal-actions">
          <Link className="btn-ghost" href={resetHref} onClick={() => setOpen(false)}>
            Reset filter
          </Link>
          <button type="submit" className="btn-primary-gradient">
            Terapkan
          </button>
        </div>
      </Modal>
    </div>
  );
}
