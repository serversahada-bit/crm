// Navigasi keyboard ala Excel untuk semua tabel isian (table.sheet-grid), dipasang sekali untuk seluruh aplikasi
// (lihat InputModeProvider). Bekerja per sel tabel (td), jadi berlaku untuk sel teks, pilihan, centang, dan tombol:
// - Tab / Shift+Tab: sel kanan / kiri, isi sel langsung terpilih (ketik = ganti isi). Di ujung baris: bawaan browser.
// - Panah kiri / kanan: pindah sel bila kursor teks sudah di ujung, atau isi sel sedang terpilih.
// - Sel yang mendapat fokus tidak tertutup kolom yang menempel di kiri (No / Tanggal): tabel digeser secukupnya.
// - Pilih banyak sel: tarik mouse, Shift+klik, atau Shift+panah. Delete / Backspace mengosongkan semua sel terpilih
//   (satu langkah Ctrl+Z), Ctrl+C menyalin sel terpilih untuk ditempel ke Google Sheet / Excel.
// Panah atas / bawah, Enter, Esc tetap ditangani masing-masing tabel.

const GRID = 'table.sheet-grid:not(.sg-auto) tbody';
const FOCUSABLE = 'input:not([type=hidden]):not(:disabled), textarea:not(:disabled), select:not(:disabled), button:not(:disabled)';

function cellOf(target: EventTarget | null): HTMLTableCellElement | null {
  const el = target as HTMLElement | null;
  const td = el?.closest?.('td');
  return td && td.closest(GRID) ? td : null;
}

const isText = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== 'checkbox' && el.type !== 'radio');

/** Isi bisa dipilih semua (input tanggal / angka tidak punya selection API). */
function selectAll(el: HTMLElement) {
  if (!isText(el)) return;
  try {
    el.select();
  } catch {
    /* tipe input tanpa seleksi */
  }
}

/** Fokus ke sel terdekat di arah `dir` pada baris yang sama; false bila sudah di ujung. */
function focusSideCell(td: HTMLTableCellElement, dir: -1 | 1): boolean {
  let next = (dir < 0 ? td.previousElementSibling : td.nextElementSibling) as HTMLElement | null;
  while (next) {
    const el = next.querySelector<HTMLElement>(FOCUSABLE);
    if (el) {
      el.focus();
      selectAll(el);
      return true;
    }
    next = (dir < 0 ? next.previousElementSibling : next.nextElementSibling) as HTMLElement | null;
  }
  return false;
}

/** Kursor teks sudah di ujung arah `dir`, atau seluruh isi terpilih. Input tanpa selection API: dianggap tidak. */
function atEdge(el: HTMLInputElement | HTMLTextAreaElement, dir: -1 | 1): boolean {
  let start: number | null;
  let end: number | null;
  try {
    start = el.selectionStart;
    end = el.selectionEnd;
  } catch {
    return false;
  }
  if (start === null || end === null) return false; // mis. input tanggal: panah dipakai browser
  const len = el.value.length;
  if (start === 0 && end === len) return true;
  return dir < 0 ? start === 0 && end === 0 : start === len && end === len;
}

function onKeyDown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const td = cellOf(e.target);
  if (!td) return;
  const el = e.target as HTMLElement;
  if (e.key === 'Tab') {
    if (focusSideCell(td, e.shiftKey ? -1 : 1)) e.preventDefault();
    return;
  }
  if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.shiftKey) return;
  const dir = e.key === 'ArrowLeft' ? -1 : 1;
  if (isText(el) && !atEdge(el, dir)) return;
  if (focusSideCell(td, dir)) e.preventDefault();
}

function onFocusIn(e: FocusEvent) {
  const td = cellOf(e.target);
  const box = td?.closest<HTMLElement>('.table-wrapper');
  if (!td || !box || getComputedStyle(td).position === 'sticky') return;
  requestAnimationFrame(() => {
    let edge = box.getBoundingClientRect().left;
    for (const c of Array.from(td.parentElement?.children ?? [])) {
      if (getComputedStyle(c).position === 'sticky') edge = Math.max(edge, c.getBoundingClientRect().right);
    }
    const left = td.getBoundingClientRect().left;
    if (left < edge) box.scrollLeft -= edge - left + 6;
  });
}

// ---------- pilih banyak sel ----------

type Pos = [number, number]; // [baris, kolom] di dalam tbody
let sel: { body: HTMLTableSectionElement; a: Pos; b: Pos } | null = null;
let drag: { body: HTMLTableSectionElement; start: Pos } | null = null;

const posOf = (td: HTMLTableCellElement): Pos => [(td.parentElement as HTMLTableRowElement).sectionRowIndex, td.cellIndex];
const isMulti = () => !!sel && (sel.a[0] !== sel.b[0] || sel.a[1] !== sel.b[1]);

function selectedCells(): HTMLTableCellElement[][] {
  if (!sel) return [];
  const [r1, r2] = [Math.min(sel.a[0], sel.b[0]), Math.max(sel.a[0], sel.b[0])];
  const [c1, c2] = [Math.min(sel.a[1], sel.b[1]), Math.max(sel.a[1], sel.b[1])];
  const out: HTMLTableCellElement[][] = [];
  for (let r = r1; r <= r2; r++) {
    const tr = sel.body.rows[r];
    if (!tr) continue;
    const line: HTMLTableCellElement[] = [];
    for (let c = c1; c <= c2; c++) if (tr.cells[c]) line.push(tr.cells[c]);
    out.push(line);
  }
  return out;
}

/** Tandai sel terpilih (atribut data-sel, tidak ditimpa React). */
function paint() {
  document.querySelectorAll('td[data-sel]').forEach((td) => td.removeAttribute('data-sel'));
  if (isMulti()) for (const line of selectedCells()) for (const td of line) td.setAttribute('data-sel', '');
}

function clearSel() {
  if (!sel && !document.querySelector('td[data-sel]')) return;
  sel = null;
  paint();
}

function setSel(body: HTMLTableSectionElement, a: Pos, b: Pos) {
  sel = { body, a, b };
  paint();
}

/** Isi sel untuk disalin: teks isian, pilihan dropdown, centang, atau tombol yang aktif. */
function cellText(td: HTMLTableCellElement): string {
  const field = td.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select');
  if (field instanceof HTMLSelectElement) return field.selectedOptions[0]?.text ?? '';
  if (field instanceof HTMLInputElement && field.type === 'checkbox') return field.checked ? 'Ya' : '';
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) return field.value;
  const on = Array.from(td.querySelectorAll<HTMLElement>('button[aria-pressed=true]')).map((b) => b.title || b.textContent?.trim() || '');
  if (td.querySelector('button[aria-pressed]')) return on.join(', ');
  return td.innerText.trim();
}

const nativeValue = (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, v);
};

/**
 * Kosongkan semua sel terpilih lewat event input biasa, jadi tiap tabel memprosesnya seperti diketik manual
 * (tercatat sebagai satu langkah Ctrl+Z karena terjadi dalam satu tick), lalu baris yang berubah disimpan.
 * Dropdown tidak dikosongkan (selalu harus punya pilihan).
 */
function clearSelected() {
  const touched = new Set<HTMLElement>();
  for (const line of selectedCells()) {
    for (const td of line) {
      const field = td.querySelector<HTMLInputElement | HTMLTextAreaElement>('input:not([type=hidden]):not(:disabled), textarea:not(:disabled)');
      if (field instanceof HTMLInputElement && field.type === 'checkbox') {
        if (field.checked) field.click();
        continue;
      }
      if (field && !field.readOnly && field.value !== '') {
        nativeValue(field, '');
        field.dispatchEvent(new Event('input', { bubbles: true }));
        touched.add(field);
      }
      for (const b of Array.from(td.querySelectorAll<HTMLButtonElement>('button[aria-pressed=true]:not(:disabled)'))) b.click();
    }
  }
  // Tabel menyimpan baris saat sel ditinggalkan (blur): picu untuk sel yang dikosongkan.
  for (const field of touched) field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

/** Shift+panah, Delete / Backspace: ditangani sebelum handler tabel (fase capture). */
function onKeyCapture(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const td = cellOf(e.target);
  if ((e.key === 'Delete' || e.key === 'Backspace') && isMulti()) {
    const act = document.activeElement;
    const editingElsewhere = !td && !!act && act !== document.body && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName);
    if (!editingElsewhere) {
      e.preventDefault();
      e.stopPropagation();
      clearSelected();
      return;
    }
  }
  if (!td) return;
  const arrows: Record<string, Pos> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  const d = arrows[e.key];
  if (d && e.shiftKey) {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLTextAreaElement && !(el.selectionStart === 0 && el.selectionEnd === el.value.length)) return;
    if (d[1] !== 0 && isText(el) && !atEdge(el, d[1] as -1 | 1)) return;
    const body = td.closest('tbody') as HTMLTableSectionElement;
    const a = sel?.body === body ? sel.a : posOf(td);
    const head = sel?.body === body ? sel.b : posOf(td);
    const r = Math.max(0, Math.min(body.rows.length - 1, head[0] + d[0]));
    const c = Math.max(0, Math.min((body.rows[r]?.cells.length ?? 1) - 1, head[1] + d[1]));
    e.preventDefault();
    e.stopPropagation();
    setSel(body, a, [r, c]);
    return;
  }
  // Tombol lain (mengetik, panah biasa, Enter) = kembali ke satu sel.
  if (e.key !== 'Shift' && !(e.key === 'Escape' && !isMulti())) clearSel();
}

function onMouseDown(e: MouseEvent) {
  if (e.button !== 0) return;
  const td = cellOf(e.target);
  if (!td) {
    if (!(e.target as HTMLElement | null)?.closest?.('.sheet-toolbar')) clearSel();
    return;
  }
  const body = td.closest('tbody') as HTMLTableSectionElement;
  const active = cellOf(document.activeElement);
  if (e.shiftKey && active && active.closest('tbody') === body) {
    // Shift+klik: perluas dari sel aktif tanpa memindah fokus.
    e.preventDefault();
    setSel(body, sel?.body === body ? sel.a : posOf(active), posOf(td));
    return;
  }
  clearSel();
  drag = { body, start: posOf(td) };
}

function onMouseOver(e: MouseEvent) {
  if (!drag || !(e.buttons & 1)) {
    drag = null;
    return;
  }
  const td = cellOf(e.target);
  if (!td || td.closest('tbody') !== drag.body) return;
  const p = posOf(td);
  if (!sel && p[0] === drag.start[0] && p[1] === drag.start[1]) return;
  if (!sel) {
    // Mulai pilih sel: keluar dari mode ketik supaya teks di sel awal tidak ikut terblok.
    (document.activeElement as HTMLElement | null)?.blur?.();
    window.getSelection()?.removeAllRanges();
    drag.body.closest('table')?.classList.add('sg-selecting');
  }
  setSel(drag.body, drag.start, p);
}

function onMouseUp() {
  if (drag) drag.body.closest('table')?.classList.remove('sg-selecting');
  drag = null;
}

/** Ctrl+C saat banyak sel terpilih: salin sebagai tabel (tab & baris baru) seperti dari Google Sheet. */
function onCopy(e: ClipboardEvent) {
  if (!isMulti() || !sel?.body.isConnected) return;
  const act = document.activeElement;
  if (act && act !== document.body && !cellOf(act) && /^(INPUT|TEXTAREA)$/.test(act.tagName)) return;
  const text = selectedCells()
    .map((line) => line.map((td) => cellText(td).replace(/[\t\r\n]+/g, ' ')).join('\t'))
    .join('\n');
  e.clipboardData?.setData('text/plain', text);
  e.preventDefault();
}

/** Pasang navigasi keyboard & pilih banyak sel di tabel isian; mengembalikan fungsi pelepas. */
export function installSheetKeys(): () => void {
  document.addEventListener('keydown', onKeyCapture, true);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('mousedown', onMouseDown);
  document.addEventListener('mouseover', onMouseOver);
  document.addEventListener('mouseup', onMouseUp);
  document.addEventListener('copy', onCopy);
  return () => {
    document.removeEventListener('keydown', onKeyCapture, true);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('mousedown', onMouseDown);
    document.removeEventListener('mouseover', onMouseOver);
    document.removeEventListener('mouseup', onMouseUp);
    document.removeEventListener('copy', onCopy);
  };
}
