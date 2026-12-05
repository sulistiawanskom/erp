# Wawancellcomp

Monorepo Wawancellcomp untuk pengelolaan akun, presensi, tugas, dan operasional usaha melalui portal owner dan staff.

**Pemilik produk:** Wawancellcomp  
**Pembuat/kreator:** [belum ditentukan]

## Fitur saat ini

- React, Vite, TypeScript strict, npm workspaces, Tailwind CSS, Framer Motion, dan Lucide.
- Portal owner (`apps/owner`) dan portal karyawan (`apps/staff`) berjalan sebagai aplikasi Vite terpisah.
- Login Firebase Email/Password; tidak ada pendaftaran publik.
- Owner membuat akun staff ber-domain `@wawancellcomp.my.id` memakai Firebase Auth secondary app agar sesi owner tetap aktif.
- Owner menentukan enam izin operasional pada profil Firestore karyawan.
- Portal staff menerima perubahan profil/izin melalui listener Firestore real-time dan hanya menampilkan menu yang diizinkan.
- Owner mengatur koordinat toko, radius geofence, dan daftar jenis presensi. Staff melihat jarak GPS langsung dan dapat mencatat presensi hanya saat berada dalam radius yang dikonfigurasi.
- Presensi staff otomatis terbuka saat GPS berada di dalam radius toko dan masih ada jenis presensi yang belum tercatat hari itu.
- Owner membuat tugas rutin (harian, mingguan, bulanan, tahunan) atau tugas dadakan untuk karyawan tertentu. Staff mengunggah foto bukti ke Cloudinary dan wajib mengisi catatan.
- Owner meninjau antrean bukti, menyetujui tugas, atau mengirim catatan revisi yang tampil langsung di portal staff.
- Modul operasional owner mencakup ledger kas, stok, catatan servis, order pelanggan, dan order supplier. Staff hanya menerima modul yang diizinkan.
- Pembayaran servis/order pelanggan dan penerimaan order supplier memakai Firestore transaction agar ledger kas, ringkasan saldo, order, dan stok diperbarui bersama.
- DP/cicilan order pelanggan selalu dicatat sebagai kas masuk; stok barang baru dikurangi sekali saat order dari stok toko diserahkan.
- Owner mengirim notifikasi email EmailJS untuk tugas dadakan dan revisi. Tautan WhatsApp berisi pesan yang sudah diformat tersedia di tugas dadakan dan antrean revisi.
- Halaman **Panduan & istilah** tersedia dari navigasi owner maupun staff, dengan langkah sesuai peran dan kamus yang dapat dicari.
- Kedua portal mendukung PWA: dapat dipasang di Android, iOS, dan komputer; aset aplikasi di-cache agar pembukaan berikutnya lebih cepat.
- Tema gelap/terang, tampilan responsif, sidebar desktop, dan navigasi bawah pada layar kecil.
- `.env.example` memuat konfigurasi Firebase, Cloudinary unsigned upload, dan EmailJS.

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
  shared/                Firebase client, auth, panduan, tipe, transaksi, dan tema
.env.example             Template variabel lingkungan
.env.local               Konfigurasi lokal (diabaikan Git)
firestore.rules          Aturan akses profil, presensi, tugas, review, serta operasi berbasis izin
.github/workflows/deploy.yml  Build dan deploy otomatis ke GitHub Pages
```

## Prasyarat

- Node.js 20 atau lebih baru dan npm.
- Proyek Firebase dengan Authentication Email/Password dan Cloud Firestore diaktifkan.

## Instalasi dan menjalankan lokal

1. Salin `.env.example` menjadi `.env.local` di root monorepo, lalu isi konfigurasi Web App Firebase, Cloudinary unsigned upload, dan EmailJS. `.env.local` berisi konfigurasi publik untuk browser dan tidak boleh berisi kata sandi atau private key.
2. Dari root, pasang dependency dan jalankan kedua aplikasi:

   ```bash
   npm install
   npm run dev
   ```

3. Vite menampilkan URL portal owner di `http://localhost:5173/owner/` dan portal staff di `http://localhost:5174/staff/`.
4. Untuk menjalankan satu portal saja gunakan `npm run dev:owner` atau `npm run dev:staff`.
5. Validasi proyek dengan `npm run typecheck` dan `npm run build`.

## Setup Firebase awal

1. Di Firebase Console, aktifkan metode **Authentication → Email/Password** dan buat akun owner pertama melalui Firebase Console (bukan melalui UI aplikasi).
2. Buat Firestore Database. Dapatkan UID akun owner dari Authentication.
3. Buat dokumen `users/{OWNER_UID}` secara manual di Firestore dengan data seperti berikut:

   ```json
   {
     "uid": "OWNER_UID",
     "email": "EMAIL_OWNER",
     "name": "NAMA_OWNER",
     "whatsapp": "NOMOR_WA_OWNER",
     "role": "Owner",
     "accountType": "owner",
     "permissions": {
       "viewCash": true,
       "inputCash": true,
       "manageStock": true,
       "manageServices": true,
       "manageOrders": true,
       "managePurchases": true
     }
   }
   ```

   Ganti nilai placeholder dengan data milik Anda. UID dokumen harus sama dengan UID akun Authentication.
4. Sebelum memasang `firestore.rules`, ganti `REPLACE_WITH_OWNER_UID` dengan UID owner tersebut. Terapkan aturan melalui Firebase Console → Firestore Database → Rules. Jangan memublikasikan aturan dengan placeholder yang belum diganti.
   Alternatif melalui Firebase CLI setelah memilih project yang benar: `firebase deploy --only firestore:rules --project <FIREBASE_PROJECT_ID>`. File `firebase.json` mengarahkan CLI ke `firestore.rules`.
5. Login owner dari portal `/` lokal, tambahkan akun karyawan dengan alamat email domain yang sesuai, dan pilih hak aksesnya.
6. Di **Presensi & lokasi**, atur koordinat/radius dan jenis presensi. Tombol ambil lokasi memerlukan izin geolokasi browser.
7. Di **Manajemen tugas**, pilih karyawan dan frekuensi. Staff dapat login dari portal di port `5174`, lalu mengirim foto bukti beserta catatan.
8. Buat Cloudinary **unsigned upload preset**. Batasi preset hanya untuk gambar, tetapkan batas ukuran (aplikasi menerima hingga 10 MB), serta batasi transformasi dan folder sesuai kebijakan usaha.
9. Buat template EmailJS dengan parameter template `to_email`, `to_name`, `subject`, `message`, `task_title`, `task_details`, dan `notification_type`. Tambahkan alamat `@wawancellcomp.my.id` sebagai penerima yang diizinkan pada konfigurasi EmailJS jika template membatasi penerima.
10. Buka **Operasional** sebagai owner untuk membuat transaksi kas, barang, servis, order pelanggan, dan order supplier. Pada staff, modul mengikuti izin yang tersimpan di profil karyawan.

## Data operasional dan sinkronisasi

- `cashEntries` adalah ledger append-only. `cashSummary/main` menyimpan saldo berjalan; pemasukan dan pengeluaran harian dihitung dari transaksi bertanggal lokal perangkat.
- `inventory` menyimpan jumlah serta harga beli/jual; stok menipis ditandai pada jumlah 2 atau kurang.
- `services` menyimpan data servis. Pemasukan dicatat ke ledger saat pembayaran diterima pada status **Selesai** atau **Diambil**.
- `customerOrders` menyimpan DP dan jumlah pembayaran. Setiap pembayaran masuk ke kas; barang stok toko dikurangi satu kali saat status berubah menjadi **Diambil**. Serah-terima mengharuskan status **Siap diambil** dan sisa pembayaran nol.
- `purchaseOrders` menyimpan detail pembelian supplier. Ketika ditandai **Diterima**, biaya dicatat sebagai kas keluar dan stok ditambah secara atomik.
- UI menggunakan Firestore transaction dengan ID event untuk mencegah duplikasi saat event yang sama diproses kembali. Rules juga membatasi perubahan ledger, saldo, dan stok yang terkait transaksi.

Firestore Rules membatasi daftar profil hanya untuk UID owner yang dikonfigurasi. Staff hanya dapat mengakses data modul sesuai izin; mengubah navigasi UI tidak memberi akses tanpa izin Firestore. Staff dapat membaca ledger dan saldo hanya dengan izin **Lihat Saldo/Omzet Kas**; izin **Input Kas** saja hanya membuka pencatatan manual. API key Firebase di frontend bukan rahasia; perlindungan data bergantung pada Authentication dan Firestore Rules yang benar.

Geofencing berjalan di browser: lokasi dihitung dengan Geolocation API dan Haversine, lalu diverifikasi UI sebelum pengiriman. Aplikasi statis di GitHub Pages dan Firebase Spark tidak memiliki backend tepercaya untuk membuktikan bahwa koordinat GPS tidak dipalsukan; jangan gunakan hasil ini sebagai verifikasi anti-kecurangan atau kontrol payroll tanpa backend yang tepercaya. Foto bukti unsigned Cloudinary juga menggunakan preset publik, jadi batasi preset di Cloudinary Console.

## Build dan GitHub Pages

GitHub Pages hanya menyajikan file statis. Workflow `.github/workflows/deploy.yml` membangun portal ke `/owner/` dan `/staff/`, memverifikasi jalur asset dan menyertakan `CNAME` di artifact sebelum deploy ke domain kustom.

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
| `VITE_CLOUDINARY_CLOUD_NAME` | Cloud name Cloudinary untuk foto bukti |
| `VITE_CLOUDINARY_UPLOAD_PRESET` | Unsigned preset Cloudinary yang dibatasi |
| `VITE_EMAILJS_SERVICE_ID` | Email service EmailJS (owner) |
| `VITE_EMAILJS_TEMPLATE_ID` | Template notifikasi EmailJS (owner) |
| `VITE_EMAILJS_PUBLIC_KEY` | Public key EmailJS (owner) |
| `VITE_OWNER_BASE_PATH` | Base URL portal owner; `/owner/` |
| `VITE_STAFF_BASE_PATH` | Base URL portal staff; `/staff/` |

Firebase `databaseURL` dan `measurementId` tidak digunakan aplikasi saat ini karena integrasi aktif hanya Firebase Authentication dan Firestore (bukan Realtime Database atau Analytics). Isi `.env.local` dari `.env.example`; file tersebut sudah di-ignore oleh Git.

Firebase API key, Cloudinary unsigned preset, dan EmailJS public key memang digunakan dari browser, sehingga tidak dapat dirahasiakan di aplikasi yang dipublikasikan. Jangan simpan kata sandi akun atau private key di variabel `VITE_*`. Batasi unsigned preset Cloudinary ke gambar, ukuran dan folder yang diperlukan; batasi template dan kuota di dashboard provider. Perbarui konfigurasi yang pernah terlanjur terekspos jika kebijakan akun mengharuskannya.

### Deploy otomatis

1. Push monorepo ke repository GitHub dengan branch utama bernama `main`.
2. Pada repository, buka **Settings → Pages**, lalu pilih **GitHub Actions** sebagai build and deployment source.
3. Buka **Settings → Secrets and variables → Actions → Variables**, lalu tambahkan variabel berikut dengan nilai dari `.env.local`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET`, `VITE_EMAILJS_SERVICE_ID`, `VITE_EMAILJS_TEMPLATE_ID`, dan `VITE_EMAILJS_PUBLIC_KEY`.
4. Push ke `main` atau jalankan workflow **Deploy Wawancellcomp to GitHub Pages** secara manual di tab **Actions**.
5. Untuk domain kustom, record DNS `CNAME` host `erp` harus mengarah ke `wawancellcomp.github.io`. Tambahkan `erp.wawancellcomp.my.id` pada **Settings → Pages → Custom domain** repository; root `CNAME` disalin ke artifact deploy.
6. Setelah workflow berhasil, portal tersedia pada `https://erp.wawancellcomp.my.id/owner/` dan `https://erp.wawancellcomp.my.id/staff/`.
7. Tambahkan `erp.wawancellcomp.my.id` ke **Firebase Authentication → Settings → Authorized domains**. Pastikan Firestore Rules sudah diterapkan dan UID owner sudah benar sebelum digunakan.
8. Buka URL HTTPS di perangkat. Android/desktop bisa memilih **Install app** dari menu browser. Di iOS/iPadOS, buka dengan Safari → **Bagikan** → **Tambahkan ke Layar Utama**.

Setiap portal memiliki manifest dan ikon sendiri. Service worker menyimpan aset statis untuk mempercepat pembukaan berikutnya; transaksi dan data tetap memerlukan koneksi internet ke Firebase. Jangan mengandalkan cache PWA sebagai penyimpanan offline untuk laporan kas.

Firebase Auth tetap menjadi layanan backend gratis pada paket Spark; deploy GitHub Pages tidak menjalankan backend server. Pastikan domain GitHub Pages ditambahkan pada daftar authorized domains Firebase Authentication. Firestore Rules harus sudah diterapkan dan UID owner telah disetel.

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
| EmailJS | Layanan pengiriman email dari aplikasi web menggunakan template. |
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

Sistem berjalan sebagai aplikasi browser statis tanpa backend khusus. EmailJS dan Cloudinary unsigned upload bergantung pada konfigurasi publik sisi klien, jadi batasi template/preset dan kuota melalui dashboard penyedia. Geofencing dan siklus tugas rutin dihitung menggunakan tanggal/lokasi browser, sehingga bukan mekanisme anti-kecurangan tepercaya. Perubahan data operasional dan notifikasi harus diuji di Firebase/EmailJS milik usaha sebelum dipakai sehari-hari; notifikasi email yang gagal tidak membatalkan data tugas/revisi yang sudah tersimpan.
