// Kode baris tabel isian.

/**
 * Baris kosong pada tampilan awal diberi kode tetap (sama di server & browser). Kode acak berbasis jam membuat
 * atribut data-row hasil server berbeda dengan browser (hydration mismatch), sehingga Enter / pindah sel di baris
 * baru tidak langsung menyimpan. Baris yang ditambah setelah halaman tampil boleh memakai kode acak.
 */
export function stableKeys<T extends { key: string; id: number | null }>(rows: T[], prefix: string): T[] {
  let i = 0;
  return rows.map((r) => (r.id === null ? { ...r, key: `${prefix}-baru-${i++}` } : r));
}
