# CRM PTSLU

Aplikasi data customer & analisa retensi Gamamilk. Membaca langsung dari database MySQL `dataslu` (XAMPP),
menggantikan pengelolaan data customer manual.

## Menjalankan

1. Start **MySQL** di XAMPP Control Panel.
2. Cek koneksi di `.env.local` (contoh di `.env.example`).
3. `npm install` lalu `npm run dev`, buka http://localhost:3000

Data dimuat dari DB lalu disimpan di memori server selama 10 menit. Tombol **Muat ulang data** memaksa ambil ulang.
Hasil hitungan halaman (dashboard, cohort, RFM, urutan customer) di-cache per data (`memo` di `src/lib/dataset.ts`), dan
ringkasan halaman utama dihitung di latar belakang setiap selesai memuat (`src/lib/summary.ts`), jadi membuka halaman tidak
menghitung ulang ratusan ribu order. Sidebar menampilkan waktu upload terakhir dari `file_upload_sheet` / `waktu_cron`.

## Login

- Akun disimpan di tabel **`login_crm`** (database `dataslu`), dibuat otomatis saat aplikasi pertama kali dibuka.
- Saat tabel masih kosong, halaman `/login` menampilkan form **Buat akun admin pertama**.
- Admin menambah akun CS/admin lain lewat menu **Pengguna**; tiap user bisa ganti password di **Akun Saya** (klik nama di sidebar).
- `.env.local` wajib berisi `SESSION_SECRET` (acak, min. 16 karakter) untuk menandatangani cookie login.
- Password disimpan sebagai hash scrypt. Salah password 5x → username dikunci 5 menit.
  Akun yang dinonaktifkan atau diganti password-nya otomatis keluar dari semua perangkat.

## Menu

| Menu | Isi |
| --- | --- |
| Dashboard | Total customer, customer RO, customer aktif, omzet, customer baru vs RO per bulan, channel, kota, CS |
| Data Customer | Semua customer 2023-sekarang (no. HP, jumlah order/RO, total belanja, segmen), filter (termasuk **Bulan**: order pertama / ada order di bulan itu / order terakhir), export Excel, detail riwayat order |
| Data Customer → Top Customer | Peringkat customer menurut total pembayaran **di rentang tanggal** (bukan seumur hidup): jumlah transaksi, hari beli, box, CS order terakhir, provinsi; filter produk, channel (bawaan CRM), CS terakhir, Top 50/100/200/500/semua; export Excel + sheet Ringkasan (`src/lib/topCustomer.ts`) |
| Riwayat Transaksi | Order mentah dari `data_transaksi` |
| Analisa RFM | 11 segmen RFM + saran tindakan, peta Recency x Frequency; bisa per tahun transaksi |
| Analisa Cohort | Tabel retensi per bulan pertama beli, kurva retensi, berapa lama customer bertahan; filter tahun & sumber customer (CSO / CRM) |
| Reminder RO | Customer yang sudah waktunya beli lagi + tombol WhatsApp, filter per CRM |
| Customer Retur | Order retur / gagal kirim dari data tracking ekspedisi + sheet retur bulanan admin / FF (link Google Sheet ditempel admin, dibaca ulang otomatis; sheet harus dibagikan "Siapa saja yang memiliki link"), alasan, rasio retur per bulan per divisi (CSO / CRM) dan per CS, customer yang tidak dihitung, status & catatan follow-up CS per order |
| Kampanye Treatment | Target satu segmen RFM (mis. Can't Lose Them) dibekukan saat kampanye dibuat, lalu dipantau closing vs target CR, per minggu, per CRM, per channel; daftar belum closing + WA + export Excel; closing dicocokkan dengan closingan tim (tab Closing perlu dicek / valid) |
| Daily Activity | Lembar kerja per CS: tugas rutin harian / pekanan (sekali per Senin-Minggu) / bulanan (diatur admin, untuk semua orang atau beberapa orang tertentu) tinggal dicentang, + catatan aktivitas lain |
| Jadwal Promo CRM | Upload file Excel / CSV (template tersedia) + kalender sebulan; ringkasan promo juga tampil di Dashboard |
| Jadwal Blasting | + Riwayat per data (90 hari): terakhir di-blast, berapa kali, total ter-blast |
| Performa Blast / Omset & Promo / Progres CS / Pertumbuhan Tim | **Otomatis dari data** (lihat bawah); input manual hanya target bulanan. Menu Biaya CRM Harian dihapus (isinya sudah di Omset & Promo; `/biaya-crm` diarahkan ke `/promo`) |
| Monitoring Respon | Rekomendasi aksi hanya diisi admin (koor / SPV); filter per CS untuk seluruh halaman |
| Matriks KPI | Target Tim CRM (target tim keseluruhan + per CRM, sama dengan Pertumbuhan Tim) vs capaian bulan itu; hanya divisi CS CRM (divisi lain dihapus, lihat `DIVISI` di `src/lib/matriksForm.ts`); import file spreadsheet HC (.xlsx / .csv) atau tempel teks |
| Pembagian CRM (admin) | Tim CRM penerima, pembagian semi otomatis (porsi harian, cuti / sakit, mode otomatis / manual-usulan), performa per CRM |
| Pengguna (admin) | Tambah akun, ubah peran & nama CS, reset password, nonaktifkan akun |

## Aturan data (lihat `src/lib/config.ts` dan `src/lib/normalize.ts`)

- **1 customer = 1 no. HP** yang dinormalisasi ke `628xxx` (tanpa +, spasi, atau -); nomor Hong Kong tetap `852xxxxxxxx`.
  Order tanpa no. HP yang valid tidak bisa dihitung sebagai customer.
- Order **marketplace** (Shopee, TikTok, Lazada, Tokopedia, dikenali dari `keterangan` / `tipe_pembayaran`) bukan data CRM:
  tidak dimuat sama sekali dan tidak tampil di Riwayat Transaksi (`MARKETPLACE_SQL` di `src/lib/normalize.ts`).
- Order non-customer (endorse / giveaway) dari CS **Afia, Bagas, Dani/Dhani, FF...** tidak dihitung sama sekali
  (`NON_CUSTOMER_CS` di `src/lib/config.ts`).
- Export Data Customer berupa file **.xlsx** agar no. HP tampil utuh di Excel, termasuk kolom produk yang pernah dibeli.
- Order dengan status batal/cancel/retur/gagal tidak dihitung. Beberapa order di hari yang sama = 1 kali beli.
- Order CSO yang retur tetap berstatus `1` di `data_transaksi`, jadi dicek lewat `resi` ke tabel **`tracking`**
  (retur / returned to sender / dibatalkan ekspedisi). Order ini tidak dihitung sebagai pembelian, customer baru, maupun omzet
  (`src/lib/retur.ts`).
- Sumber customer = channel order pertama: **CSO** (iklan / WA) atau CRM.
- RFM per tahun: hanya order tahun tsb, Recency dihitung per 31 Desember (atau data terakhir untuk tahun berjalan).
- Produk dibaca dari `barang_1` → `barang` → `isi_paket` → `keterangan`. Order tanpa info produk sebelum 2024 (Jan-Nov 2023)
  dan kode paket `R-n`/`S-n` tanpa nama produk dianggap **Gamamilk**.
- Status: Aktif ≤ 60 hari, Pasif 61-180 hari, Churn > 180 hari sejak order terakhir.
- RFM: Recency & Frequency memakai batas tetap, Monetary memakai kuintil total belanja.

## Pembagian customer ke CRM

- **Aturan per anggota** (tombol Atur, kolom `wilayah` & `produk` di `crm_tim`, `src/lib/pembagianRules.ts`): wilayah customer
  (semua / Indonesia / Hong Kong = no. 852) dan produk order pertama yang diterima (GM, GMP, GP, GPE = Gamamilk Plus Eco dikenali dari
  nama barang "ECO", GMS = Sereal, lain-lain; kosong = semua). Bila hari itu tidak ada anggota yang cocok, dibagikan ke anggota lain
  dan usulannya ditandai "di luar aturan".
- **Customer Baru CSO per Bulan**: per bulan order pertama, berapa yang sudah masuk data CRM dan ke CRM siapa (link ke Data Customer).
- **Pindahkan customer**: semua customer seorang CRM (anggota atau riwayat, mis. Sherly_fr) dipindah ke anggota lain.

- Tim CRM penerima diatur admin di menu **Pembagian CRM** (tabel `crm_tim`); hasil pembagian di tabel `crm_pembagian`.
  Keduanya dibuat otomatis. Kolom `data_customer.crm` tidak diubah.
- Customer baru CSO dengan order pertama sejak `DISTRIBUTION_START` dibagikan otomatis setiap data dimuat (tiap 10 menit)
  ke CRM aktif dengan jatah paling sedikit di bulan order pertamanya.
- Customer dibagikan setelah paketnya tercatat diterima di `tracking`, atau setelah `DISTRIBUTION_WAIT_DAYS` hari bila data
  tracking belum masuk. Admin bisa mengganti CRM pemegang dari halaman detail customer.

## Laporan otomatis (tanpa input)

- Sumber utama: order CRM di `data_transaksi` (`src/lib/crmOrders.ts`): omset, closing (no. HP unik per hari), box,
  **ongkir** = kolom `ongkir`, **biaya penanganan COD** = kolom `fee`, **voucher / diskon ongkir** = kolom `diskon` (ongkir + biaya
  penanganan yang ditanggung, jadi biaya penanganan tidak dihitung dua kali), free produk & hadiah dari kolom `hadiah` (`1_Nama;`, dalam pcs).
  **Cashback** dari catatan `CASHBACK 10000` di kolom `keterangan` (harga sudah dipotong; ikut spend Performa Blast).
  Omset & Promo Harian menampilkan ketiganya + % yang ditanggung voucher, dan rekap free produk / hadiah per item (juga sheet kedua di export).
- `data_crm_blast` (sheet PERFORMA BLAST CRM) tidak dipakai: kolom biayanya beku sejak Sep 2026.
- Sales promotion & leads CS akuisisi diambil dari file Progres yang sudah diimpor (`data_cos_harian`, `data_crm_cs`) sebagai pembanding.
- Spend Performa Blast = voucher ongkir. Tabel lama `crm_biaya_lain` / `crm_biaya_harian` tidak dipakai lagi (kosong).
- Progres CS Harian: CS di `PROGRES_HIDDEN_CS` (`src/lib/config.ts`, mis. Intan, Kiky) tidak ditampilkan; baris Total per tim (up sell tim);
  **CR data baru / CR RO 1 up** per CRM (`src/lib/progresOtomatis.ts`): customer yang order terakhirnya 2 bulan sebelum bulan laporan
  (baru = 1x beli, milik CRM pemegang dari Pembagian; RO 1 up = sudah >= 2x beli, milik CS CRM order terakhirnya), closing = beli lagi
  di bulan laporan (semua produk & channel).
- Pertumbuhan Tim CRM: hanya anggota aktif Tim CRM (menu Pembagian CRM); variasi nama satu orang digabung lewat `csKey`
  (`src/lib/capaian.ts`, mis. SHERLY + SHERLY_FR). Progres tim per bulan setahun + detail per CS. Target bulanan diisi lewat
  tombol **Isi target** (target tim keseluruhan = baris `TIM CRM`, kosong = jumlah target per CRM, + semua CS sekaligus), tabel `crm_pertumbuhan_tim`; % capaian tim hanya menghitung CS yang punya target.
  Bulan berjalan: kartu **Briefing Harian** (capaian s.d. tanggal data terakhir vs bulan lalu s.d. tanggal yang sama, kekurangan box,
  perlu per hari) dan % pertumbuhan dihitung s.d. tanggal yang sama.
- Produk **Gamamilk Sereal** punya kode sendiri (`SEREAL`) dan ikut filter "Gamamilk (semua varian)".

## Kampanye treatment

- Admin membuat kampanye di menu **Kampanye Treatment**: segmen, produk, tanggal mulai/selesai, target CR. Daftar customer
  segmen tsb disimpan (tabel `crm_kampanye`, `crm_kampanye_customer`) karena customer yang closing otomatis pindah segmen.
- Closing = customer di daftar yang punya order sukses produk kampanye antara tanggal mulai dan selesai, lewat channel apa pun
  (rincian lewat CRM vs channel lain ditampilkan). Order retur dan non-customer tidak dihitung.
- Selama kampanye belum mulai, daftar customer bisa diambil ulang dari data terbaru.

## Struktur

- `src/lib/dataset.ts`: memuat & membersihkan data, profil customer, skor RFM
- `src/lib/cohort.ts`: retensi cohort & lama bertahan
- `src/lib/rfm.ts`: definisi segmen
- `src/lib/pembagian.ts`: pembagian customer baru CSO ke tim CRM
- `src/lib/auth.ts`, `session.ts`, `users.ts`, `password.ts`: login & akun
- `src/proxy.ts`: mengalihkan request tanpa login ke `/login`
- `src/app/(crm)/*`: halaman CRM (Server Components, filter lewat URL); `src/app/login`: halaman login
