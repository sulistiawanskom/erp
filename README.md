# Wawancellcomp

Monorepo Wawancellcomp untuk pengelolaan akun, presensi, tugas, dan operasional usaha melalui portal owner dan staff.

**Pemilik produk:** Wawancellcomp  
**Pembuat/kreator:** [belum ditentukan]

## Fitur saat ini

- React, Vite, TypeScript strict, npm workspaces, Tailwind CSS, Framer Motion, dan Lucide.
- Portal owner (`apps/owner`) dan portal karyawan (`apps/staff`) berjalan sebagai aplikasi Vite terpisah.
- Login Firebase Email/Password; tidak ada pendaftaran publik.
- Tombol demo tamu Owner dan Staff menggunakan data contoh lokal, bersifat read-only, dan tidak menulis ke Firebase. Portal memulai dalam bahasa Inggris; pilihan EN/ID disimpan pada perangkat.
- Owner membuat akun staff ber-domain `@wawancellcomp.my.id` memakai Firebase Auth secondary app agar sesi owner tetap aktif.
- Owner menentukan enam izin operasional pada profil Firestore karyawan.
- Portal staff menerima perubahan profil/izin melalui listener Firestore real-time dan hanya menampilkan menu yang diizinkan.
- Owner dan staff memiliki halaman profil untuk foto profil/sampul, titel, kontak, alamat, tanggal lahir, kontak darurat, tautan sosial, dan penggantian kata sandi. Staff juga melihat ringkasan aktivitas; Owner dapat mengubah nama profilnya.
- Profil tidak menampilkan UID atau hak akses operasional. Staff hanya dapat memperbarui kolom pribadi yang diizinkan Rules; jabatan, email, dan izin tetap dikelola Owner. Foto profil/sampul memakai unsigned upload Cloudinary.
- Tanggal profil dan tenggat tugas ditampilkan dalam format `dd/mm/yyyy`.
- Semua kolom kata sandi memiliki tombol tampil/sembunyi, sedangkan form nominal Rupiah menampilkan pemisah ribuan titik.
- Owner mengatur koordinat toko, radius geofence, dan daftar jenis presensi. Staff melihat jarak GPS langsung dan dapat mencatat presensi hanya saat berada dalam radius yang dikonfigurasi.
- Presensi staff otomatis terbuka saat GPS berada di dalam radius toko dan masih ada jenis presensi yang belum tercatat hari itu.
- Owner membuat tugas rutin (harian, mingguan, bulanan, tahunan), Tugas Langsung/Ad-hoc Task, atau Rapat satu kali untuk karyawan tertentu, dengan tenggat berupa tanggal/jam, job desk, dan prioritas.
- Owner dan staff dapat melihat tugas dalam daftar, kalender bulanan, atau kalender mingguan. Item kalender menandai job desk, prioritas, status review, dan tenggat yang dekat atau terlewati; klik item membuka detail tugas/review.
- Staff mengunggah foto bukti ke Cloudinary dan wajib mengisi catatan. Tugas rutin berulang menurut frekuensi yang dipilih, dihitung mulai dari tenggat pertama.
- Owner meninjau antrean bukti, menyetujui tugas, atau mengirim catatan revisi yang tampil langsung di portal staff.
- Modal izin perangkat tampil sekali setelah login pertama pada tiap portal dan dapat dibuka kembali dari topbar. Pengguna dapat menguji izin lokasi, kamera, mikrofon, serta Contact Picker jika tersedia.
- Modul operasional owner mencakup ledger kas, stok, catatan servis, order pelanggan, dan order supplier. Staff hanya menerima modul yang diizinkan.
- Staff dengan izin **Kelola Order Pesanan** juga mendapat aplikasi faktur untuk membuat, mencetak/mengekspor PDF, melihat riwayat real-time, dan mengimpor/mengekspor cadangan JSON. Faktur utama tersimpan di Firestore; snapshot JSON lokal diperbarui saat faktur baru pertama kali ditambahkan setiap hari.
- Owner dapat mengunduh ekspor JSON Firestore, melihat 100 aktivitas metadata terbaru, dan memulihkan hanya dokumen yang belum ada. Faktur tetap dokumen terpisah dari ledger kas.
- Data localStorage lama pada origin yang sama digabung satu kali ke Firestore tanpa menimpa nomor faktur yang sudah ada. Karena browser memisahkan penyimpanan antar-domain, ekspor JSON dari domain lama lalu impor pada domain baru untuk memigrasikan data antar-domain.
- Pembayaran servis/order pelanggan dan penerimaan order supplier memakai Firestore transaction agar ledger kas, ringkasan saldo, order, dan stok diperbarui bersama.
- DP/cicilan order pelanggan selalu dicatat sebagai kas masuk; stok barang baru dikurangi sekali saat order dari stok toko diserahkan.
- Aksi email pada profil, tugas baru, dan revisi membuka Zoho Mail dengan penerima, subjek, dan isi draft terisi. Rincian tugas dapat diunduh sebagai PDF lalu dilampirkan manual di compose Zoho; browser tidak mengizinkan aplikasi melampirkan file lokal secara otomatis.
- Halaman **Panduan & istilah** tersedia dari navigasi owner maupun staff, dengan langkah sesuai peran dan kamus yang dapat dicari.
- Kedua portal mendukung PWA: dapat dipasang di Android, iOS, dan komputer; aset aplikasi di-cache agar pembukaan berikutnya lebih cepat.
- Tema gelap/terang dengan gaya Notion-style yang clean, tampilan responsif, sidebar desktop yang dapat diciutkan menjadi ikon, tombol logout di sidebar/topbar, dan navigasi bawah pada layar kecil.
- `.env.example` memuat konfigurasi Firebase dan Cloudinary.

## Struktur direktori

```text
apps/
  owner/
    public/              Ikon PWA, favicon, dan ikon layar utama owner
    src/                 Portal owner dan fitur manajemen
  staff/
    public/              Ikon PWA, favicon, dan ikon layar utama staff
    src/                 Portal karyawan dan fitur operasional
packages/
  shared/                Firebase client, auth, panduan, kalender tugas, izin perangkat, tipe, transaksi, dan tema
.env.example             Template variabel lingkungan
.env.local               Konfigurasi lokal (diabaikan Git)
firestore.rules          Aturan akses profil, presensi, tugas, review, serta operasi berbasis izin
.github/workflows/deploy.yml  Build dan deploy otomatis ke GitHub Pages
```

## Prasyarat

- Node.js 20 atau lebih baru dan npm.
- Proyek Firebase dengan Authentication Email/Password dan Cloud Firestore diaktifkan.

## Instalasi dan menjalankan lokal

1. Salin `.env.example` menjadi `.env.local` di root monorepo, lalu isi konfigurasi Web App Firebase dan Cloudinary unsigned upload. `.env.local` berisi konfigurasi publik untuk browser dan tidak boleh berisi kata sandi atau private key.
2. Dari root, pasang dependency dan jalankan kedua aplikasi:

   ```bash
   npm install
   npm run dev
   ```

3. Vite menampilkan URL portal owner di `http://localhost:5173/owner/` dan portal staff di `http://localhost:5174/staff/`.
4. Untuk menjalankan satu portal saja gunakan `npm run dev:owner` atau `npm run dev:staff`.
5. Validasi proyek dengan `npm run typecheck`, `npm run test:rules`, dan `npm run build`. Tes Rules menggunakan Firestore Emulator; Java diperlukan saat tes dijalankan.

## Setup Firebase awal

1. Di Firebase Console, aktifkan metode **Authentication → Email/Password** dan buat akun owner melalui Firebase Console (bukan melalui UI aplikasi) dengan email `admin@wawancellcomp.my.id`.
2. Buat Firestore Database. Saat email owner tersebut login, aplikasi otomatis membuat atau memperbarui `users/{uid}`; dokumen UID tidak perlu dibuat manual.
3. Pastikan `VITE_OWNER_EMAIL=admin@wawancellcomp.my.id` ada di `.env.local`. Untuk GitHub Pages, tambahkan nilai yang sama sebagai Actions Variable `VITE_OWNER_EMAIL`.
4. Terapkan `firestore.rules` melalui Firebase Console → Firestore Database → Rules. Fungsi `isOwner()` mengenali UID owner lama dan email Auth `admin@wawancellcomp.my.id`; jika email owner diganti, samakan nilainya di `.env.local`, GitHub Actions Variables, dan `firestore.rules`. Rules terbaru juga mengizinkan field tugas (termasuk Rapat) dan pembaruan profil pribadi staff, serta mengizinkan faktur dikelola Owner dan staff dengan izin **Kelola Order Pesanan**. Publikasikan Rules terbaru agar akses tersebut tersedia.
   Alternatif melalui Firebase CLI setelah memilih project yang benar: `firebase deploy --only firestore:rules --project <FIREBASE_PROJECT_ID>`. File `firebase.json` mengarahkan CLI ke `firestore.rules`.
5. Login owner dari portal `/` lokal, tambahkan akun karyawan dengan alamat email domain yang sesuai, dan pilih hak aksesnya.
6. Di **Presensi & lokasi**, atur koordinat/radius dan jenis presensi. Tombol ambil lokasi memerlukan izin geolokasi browser.
7. Di **Manajemen tugas**, pilih karyawan, frekuensi, prioritas, tanggal, dan waktu tenggat pertama. Staff dapat login dari portal di port `5174`, melihat tugas pada daftar/kalender, lalu mengirim foto bukti beserta catatan.
8. Buat Cloudinary **unsigned upload preset**. Batasi preset hanya untuk gambar, tetapkan batas ukuran (aplikasi menerima hingga 10 MB), serta batasi transformasi dan folder sesuai kebijakan usaha.
9. Aksi **Buka Zoho Mail** membuka draft berisi email karyawan, subjek, dan rincian tugas/revisi. Untuk tugas, unduh PDF dari aplikasi lalu pilih file itu sebagai lampiran di Zoho Mail.
10. Buka **Operasional** sebagai owner untuk membuat transaksi kas, barang, servis, order pelanggan, dan order supplier. Pada staff, modul mengikuti izin yang tersimpan di profil karyawan.

Jika pembuatan tugas menampilkan **Missing or insufficient permissions**, periksa Rules yang sedang aktif di Firebase Console. Email akun harus cocok dengan `isOwner()` dan Rules yang diterbitkan harus mengizinkan field tugas `dueAt`, `priority`, `assignedToRole`, serta jenis `routine`, `adHoc`, dan `meeting`. File lokal `firestore.rules` saja tidak mengubah Rules yang aktif di Firebase.

## Data operasional dan sinkronisasi

- `cashEntries` adalah ledger append-only. `cashSummary/main` menyimpan saldo berjalan; pemasukan dan pengeluaran harian dihitung dari transaksi bertanggal lokal perangkat.
- `inventory` menyimpan jumlah serta harga beli/jual; stok menipis ditandai pada jumlah 2 atau kurang.
- `services` menyimpan data servis. Pemasukan dicatat ke ledger saat pembayaran diterima pada status **Selesai** atau **Diambil**.
- `customerOrders` menyimpan DP dan jumlah pembayaran. Setiap pembayaran masuk ke kas; barang stok toko dikurangi satu kali saat status berubah menjadi **Diambil**. Serah-terima mengharuskan status **Siap diambil** dan sisa pembayaran nol.
- `purchaseOrders` menyimpan detail pembelian supplier. Ketika ditandai **Diterima**, biaya dicatat sebagai kas keluar dan stok ditambah secara atomik.
- UI menggunakan Firestore transaction dengan ID event untuk mencegah duplikasi saat event yang sama diproses kembali. Rules juga membatasi perubahan ledger, saldo, dan stok yang terkait transaksi.

Firestore Rules membatasi akses owner berdasarkan email Auth yang dikonfigurasi. Staff hanya dapat mengakses data modul sesuai izin; mengubah navigasi UI tidak memberi akses tanpa izin Firestore. Staff dapat membaca ledger dan saldo hanya dengan izin **Lihat Saldo/Omzet Kas**; izin **Input Kas** saja hanya membuka pencatatan manual. API key Firebase di frontend bukan rahasia; perlindungan data bergantung pada Authentication dan Firestore Rules yang benar.

## Cadangan dan riwayat aktivitas

- Owner dapat mengekspor koleksi Firestore yang dipakai aplikasi menjadi file JSON, lalu memulihkan file hanya ke Firebase project asalnya. Pemulihan bersifat **merge missing-only**: dokumen dengan ID yang sudah ada dilewati, tanpa menimpa atau menghapus dokumen aktif. Jika proses terhenti, impor ulang file yang sama aman untuk mengisi dokumen yang masih hilang.
- Ekspor dilakukan manual dan membaca koleksi secara berurutan, bukan snapshot atomik. Perubahan data selama ekspor dapat membuat isi lintas koleksi tidak mewakili satu waktu yang sama. Backup mencakup data profil/transaksi termasuk PII, tidak dienkripsi, dan harus disimpan di media pribadi yang terlindungi. Backup tidak mencakup akun Firebase Authentication/password maupun file foto Cloudinary; Firebase Spark tidak menyediakan backup terjadwal melalui aplikasi ini.
- Log aktivitas menyimpan metadata (UID pelaku, jenis tindakan/entitas, ID dokumen, waktu), bukan snapshot nilai lama/baru. Rules membuat event append-only dan hanya owner dapat membaca riwayat, tetapi aplikasi GitHub Pages tidak memiliki backend tepercaya sehingga log ini bukan bukti audit forensik.
- Faktur adalah dokumen tersendiri dan tidak otomatis menambah ledger kas. Catat pembayaran aktual melalui modul kas/order yang sesuai agar tidak terjadi penghitungan ganda.

Tes Firestore Rules dapat dijalankan dari root:

```bash
npm run test:rules
```

Tes memakai Firebase CLI versi terkunci melalui `npx` dan Firestore Emulator lokal; menjalankan tes tidak menerbitkan Rules ke Firebase produksi. Terapkan `firestore.rules` secara manual hanya setelah memastikan proyek Firebase yang dipilih benar.

Geofencing berjalan di browser: lokasi dihitung dengan Geolocation API dan Haversine, lalu diverifikasi UI sebelum pengiriman. Aplikasi statis di GitHub Pages dan Firebase Spark tidak memiliki backend tepercaya untuk membuktikan bahwa koordinat GPS tidak dipalsukan; jangan gunakan hasil ini sebagai verifikasi anti-kecurangan atau kontrol payroll tanpa backend yang tepercaya. Foto bukti unsigned Cloudinary juga menggunakan preset publik, jadi batasi preset di Cloudinary Console.

## Build dan GitHub Pages

GitHub Pages hanya menyajikan file statis. Workflow `.github/workflows/deploy.yml` otomatis membangun portal ke `/owner/` dan `/staff/`, merakit hasilnya menjadi satu artifact beserta `CNAME` untuk `erp.wawancellcomp.my.id`, lalu deploy setiap push ke branch `main`. Workflow juga dapat dijalankan manual dari tab **Actions**.

### Konfigurasi `.env.local`

Variabel yang dibaca pada build:

| Variabel | Kegunaan |
|---|---|
| `VITE_FIREBASE_API_KEY` | Identitas Web App Firebase |
| `VITE_FIREBASE_AUTH_DOMAIN` | Domain Firebase Authentication |
| `VITE_FIREBASE_PROJECT_ID` | ID proyek Firestore |
| `VITE_FIREBASE_STORAGE_BUCKET` | Bucket proyek Firebase |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Sender ID Web App Firebase |
| `VITE_FIREBASE_APP_ID` | ID Web App Firebase |
| `VITE_OWNER_EMAIL` | Email Firebase Auth yang mendapat akses owner; samakan dengan `firestore.rules` |
| `VITE_CLOUDINARY_CLOUD_NAME` | Cloud name Cloudinary untuk foto bukti |
| `VITE_CLOUDINARY_UPLOAD_PRESET` | Unsigned preset Cloudinary yang dibatasi |
| `VITE_OWNER_BASE_PATH` | Base URL portal owner; `/owner/` |
| `VITE_STAFF_BASE_PATH` | Base URL portal staff; `/staff/` |

Firebase `databaseURL` dan `measurementId` tidak digunakan aplikasi saat ini karena integrasi aktif hanya Firebase Authentication dan Firestore (bukan Realtime Database atau Analytics). Isi `.env.local` dari `.env.example`; file tersebut sudah di-ignore oleh Git.

Firebase API key dan Cloudinary unsigned preset memang digunakan dari browser, sehingga tidak dapat dirahasiakan di aplikasi yang dipublikasikan. Jangan simpan kata sandi akun atau private key di variabel `VITE_*`. Batasi unsigned preset Cloudinary ke gambar, ukuran dan folder yang diperlukan.

### Deploy otomatis

1. Push monorepo ke repository GitHub dengan branch utama bernama `main`.
2. Pada repository, buka **Settings → Pages**, lalu pilih **GitHub Actions** sebagai build and deployment source.
3. Buka **Settings → Secrets and variables → Actions → Variables**, lalu tambahkan variabel berikut dengan nilai dari `.env.local`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_OWNER_EMAIL`, `VITE_CLOUDINARY_CLOUD_NAME`, dan `VITE_CLOUDINARY_UPLOAD_PRESET`.
4. Push ke `main` atau jalankan workflow **Deploy Wawancellcomp to GitHub Pages** secara manual di tab **Actions**.
5. Untuk domain kustom, record DNS `CNAME` host `erp` harus mengarah ke `wawancellcomp.github.io`. Tambahkan `erp.wawancellcomp.my.id` pada **Settings → Pages → Custom domain** repository; root `CNAME` disalin ke artifact deploy.
6. Setelah workflow berhasil, portal tersedia pada `https://erp.wawancellcomp.my.id/owner/` dan `https://erp.wawancellcomp.my.id/staff/`.
7. Tambahkan `erp.wawancellcomp.my.id` ke **Firebase Authentication → Settings → Authorized domains**. Pastikan Firestore Rules sudah diterapkan dan `VITE_OWNER_EMAIL` cocok dengan email owner yang digunakan.
8. Buka URL HTTPS di perangkat. Android/desktop bisa memilih **Install app** dari menu browser. Di iOS/iPadOS, buka dengan Safari → **Bagikan** → **Tambahkan ke Layar Utama**.

Setiap portal memiliki manifest dan ikon sendiri. Service worker menyimpan aset statis untuk mempercepat pembukaan berikutnya; transaksi dan data tetap memerlukan koneksi internet ke Firebase. Jangan mengandalkan cache PWA sebagai penyimpanan offline untuk laporan kas.

Firebase Auth tetap menjadi layanan backend gratis pada paket Spark; deploy GitHub Pages tidak menjalankan backend server. Pastikan `erp.wawancellcomp.my.id` ditambahkan pada daftar authorized domains Firebase Authentication. Firestore Rules harus sudah diterapkan dan email owner telah disetel.

## Kamus istilah

| Istilah | Penjelasan sederhana |
|---|---|
| Frontend | Bagian aplikasi yang terlihat: layar, menu, formulir, dan tombol. |
| Backend | Layanan di balik layar untuk menyimpan atau memproses data. Pada proyek ini Firebase menjadi backend; tidak ada server khusus milik aplikasi. |
| Base path | Bagian alamat URL tempat portal dipasang, misalnya `/nama-repo/owner/`. |
| Cloud | Komputer dan penyimpanan yang diakses lewat internet, bukan hanya dari satu perangkat lokal. |
| Firebase Authentication | Layanan untuk memeriksa identitas pengguna saat login. |
| Firebase Spark plan | Paket gratis Firebase dengan batas pemakaian dan tanpa Cloud Functions. |
| Firestore | Database Firebase yang menyimpan data dalam dokumen dan dapat mengirim pembaruan langsung ke aplikasi. |
| Firestore Rules | Aturan di database yang memutuskan akun mana boleh membaca atau mengubah data. |
| Transaction | Sekumpulan perubahan database yang disimpan bersama atau dibatalkan bersama jika ada yang gagal. |
| Ledger | Buku transaksi yang menyimpan setiap pemasukan dan pengeluaran sebagai riwayat. |
| Geofencing | Pemeriksaan apakah lokasi perangkat berada di dalam radius dari lokasi toko. |
| GPS / Geolocation API | Teknologi dan fitur browser untuk memperkirakan lokasi perangkat setelah pengguna memberi izin. |
| Haversine | Rumus untuk menghitung jarak antara dua koordinat di permukaan bumi. |
| Cloudinary | Layanan penyimpanan gambar; aplikasi menyimpan tautan foto bukti setelah diunggah. |
| Unsigned upload preset | Pengaturan Cloudinary untuk menerima unggahan dari browser tanpa server penanda tangan. Karena publik, preset perlu dibatasi. |
| Zoho Mail | Aplikasi email yang dibuka untuk membuat draft dengan penerima, subjek, dan isi pesan dari portal. |
| Approval Workflow | Alur persetujuan. Misalnya karyawan mengirim foto tugas, lalu owner menyetujui atau meminta revisi. |
| Permission / hak akses | Izin yang menentukan modul dan tindakan apa yang tersedia untuk akun staff. |
| Idempotensi | Operasi yang jika dikirim ulang dengan ID sama tidak menggandakan perubahan. |
| Omzet | Total pemasukan penjualan dalam periode tertentu, belum dikurangi biaya untuk menjadi laba. |
| DP / uang muka | Pembayaran awal untuk pesanan pelanggan; cicilan berikutnya dicatat sebagai transaksi tersendiri. |
| PWA | Aplikasi web yang dapat dipasang di layar utama dan dibuka menyerupai aplikasi biasa. |
| Manifest | Berkas yang mendeskripsikan nama, ikon, warna, dan alamat awal PWA. |
| Service worker | Skrip browser untuk mengelola cache aset aplikasi. Cache aset tidak berarti data transaksi bisa dipakai offline. |
| GitHub Pages | Hosting GitHub untuk file situs statis; tidak menjalankan backend server. |
| GitHub Actions | Otomatisasi GitHub yang menjalankan build dan deploy saat ada perubahan kode. |
| Monorepo | Satu repositori yang menampung beberapa aplikasi dan kode bersama. |
| npm workspace | Fitur npm untuk mengelola beberapa aplikasi/paket di dalam monorepo. |
| Vite | Alat untuk menjalankan aplikasi saat pengembangan dan membuat file hasil build. |
| Secondary Firebase App | Instance Firebase tambahan untuk membuat akun staff tanpa mengganti sesi login owner. |
| Supplier | Pemasok barang untuk kebutuhan stok toko. |
| Variabel lingkungan | Pengaturan seperti ID proyek yang dibaca saat aplikasi dibuat. Variabel `VITE_*` akan terlihat di browser dan bukan tempat menyimpan kata sandi. |
| Zona waktu perangkat | Zona waktu lokal yang dipakai untuk tanggal transaksi kas dan siklus tugas. |

## Batasan teknis

Sistem berjalan sebagai aplikasi browser statis tanpa backend khusus. Zoho Mail dibuka sebagai compose draft dan pengguna tetap meninjau serta mengirim pesan dari akun Zoho; lampiran PDF dipilih manual karena browser tidak dapat menyuntikkan file lokal ke aplikasi email. Cloudinary unsigned upload memakai konfigurasi publik sisi klien, jadi batasi preset melalui dashboard penyedia. Geofencing dan siklus tugas rutin dihitung menggunakan tanggal/lokasi browser, sehingga bukan mekanisme anti-kecurangan tepercaya.
