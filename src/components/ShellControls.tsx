'use client';

import { useEffect, useRef } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';

export function MobileNavToggle() {
  return (
    <button
      className="mobile-toggle"
      aria-label="Buka menu"
      onClick={() => document.body.classList.toggle('nav-open')}
    >
      <Menu size={22} />
    </button>
  );
}

const THEME_KEY = 'crm_theme';

// Tema disimpan di atribut data-theme pada <html>; ikon yang tampil diatur lewat CSS.
export function ThemeToggle() {
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
    } catch {}
  }, []);

  const toggle = () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  };

  return (
    <button className="icon-button theme-toggle" onClick={toggle} title="Ganti tema terang/gelap" aria-label="Ganti tema">
      <Sun size={18} className="icon-sun" />
      <Moon size={18} className="icon-moon" />
    </button>
  );
}

/** Select yang langsung mengirim form induknya saat nilainya berubah. */
export function AutoSubmitSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`dropdown-select ${props.className ?? ''}`}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    />
  );
}

/** Input (mis. bulan / tanggal) yang langsung mengirim form induknya saat nilainya diganti. */
export function AutoSubmitInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`input-text ${props.className ?? ''}`}
      onChange={(e) => e.currentTarget.value && e.currentTarget.form?.requestSubmit()}
    />
  );
}

/** Jeda sebelum filter dikirim, supaya mengetik tanggal / kata kunci tidak memuat ulang di tiap huruf. */
const AUTO_DELAY = 600;

function useDebouncedSubmit() {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (form: HTMLFormElement | null, delay = AUTO_DELAY) => {
    clearTimeout(timer.current);
    if (!form) return;
    if (delay <= 0) form.requestSubmit();
    else timer.current = setTimeout(() => form.requestSubmit(), delay);
  };
}

/**
 * Input tanggal filter yang langsung menerapkan filter (tanpa tombol Terapkan).
 * Dikirim setelah tanggal lengkap & tahunnya masuk akal, dengan jeda singkat agar mengetik tahun per digit tidak memicu muat ulang.
 */
export function AutoSubmitDate(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'>) {
  const submit = useDebouncedSubmit();
  return (
    <input
      {...props}
      type="date"
      className={`input-text ${props.className ?? ''}`}
      onChange={(e) => {
        const el = e.currentTarget;
        const v = el.value;
        const ok = v ? /^(19|20)\d{2}-\d{2}-\d{2}$/.test(v) : !props.required;
        submit(ok ? el.form : null);
      }}
    />
  );
}

/** Kolom cari yang langsung menerapkan filter saat berhenti mengetik (Enter = langsung). */
export function AutoSubmitSearch(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'defaultValue'> & { defaultValue?: string }) {
  const submit = useDebouncedSubmit();
  const ref = useRef<HTMLInputElement>(null);
  const { defaultValue = '', ...rest } = props;
  // Nilai dari URL bisa berubah dari luar (mis. chip filter dihapus); samakan bila kolom tidak sedang diketik.
  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el) el.value = defaultValue;
  }, [defaultValue]);
  return (
    <input
      {...rest}
      ref={ref}
      defaultValue={defaultValue}
      className={`input-text ${props.className ?? ''}`}
      onChange={(e) => submit(e.currentTarget.form)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          submit(e.currentTarget.form, 0);
        }
      }}
    />
  );
}

export function NavBackdrop() {
  return <div className="nav-backdrop" onClick={() => document.body.classList.remove('nav-open')} />;
}
