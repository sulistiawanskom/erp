import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, Search, Smartphone, UserRound } from "lucide-react";

export type GuideAudience = "owner" | "staff";

interface GuidePageProps {
  audience: GuideAudience;
}

const glossary = [
  ["Approval workflow", "Alur persetujuan. Contohnya, karyawan mengirim foto tugas, lalu owner menyetujui atau meminta revisi."],
  ["Backend", "Bagian di balik layar yang menyimpan dan memproses data. Di aplikasi ini, Firebase menyediakan layanan backend; aplikasi web tidak memiliki server khusus."],
  ["Base path", "Bagian alamat URL tempat portal dipasang, misalnya /nama-repo/owner/. Pengaturan ini membuat file aplikasi tetap ditemukan di GitHub Pages."],
  ["Cloud", "Layanan komputer dan penyimpanan yang dapat diakses melalui internet, bukan hanya dari satu komputer di toko."],
  ["Cloudinary", "Layanan penyimpanan gambar. Foto bukti tugas diunggah ke Cloudinary, lalu aplikasi menyimpan tautan fotonya."],
  ["Cloudinary unsigned upload", "Cara mengunggah gambar tanpa kunci rahasia di browser. Karena preset-nya dapat dilihat publik, preset perlu dibatasi di dashboard Cloudinary."],
  ["Zoho Mail", "Aplikasi email yang dibuka oleh portal dengan draft penerima, subjek, dan isi pesan tugas atau revisi yang sudah terisi."],
  ["Frontend", "Bagian aplikasi yang terlihat dan digunakan melalui layar, tombol, formulir, serta menu."],
  ["Firebase Authentication", "Layanan Firebase untuk memastikan siapa yang sedang masuk menggunakan email dan kata sandi."],
  ["Firebase Spark plan", "Paket gratis Firebase dengan batas penggunaan tertentu. Paket ini tidak menyediakan Cloud Functions untuk proses server khusus."],
  ["Firestore", "Database online Firebase. Data disimpan sebagai dokumen dan diperbarui langsung sehingga perubahan dapat terlihat tanpa memuat ulang halaman."],
  ["Firestore Rules", "Aturan di database yang menentukan akun mana boleh membaca atau mengubah data. Menyembunyikan menu saja bukan pengganti aturan ini."],
  ["Geofencing", "Pemeriksaan apakah lokasi perangkat berada di dalam radius yang ditentukan dari lokasi toko."],
  ["GitHub Actions", "Otomatisasi di GitHub. Workflow proyek membangun portal dan mengirim hasilnya ke GitHub Pages saat ada push ke branch utama."],
  ["GitHub Pages", "Layanan GitHub untuk menerbitkan situs statis. Layanan ini menyajikan aplikasi web, bukan menjalankan server aplikasi."],
  ["GPS dan Geolocation API", "GPS membantu perangkat memperkirakan lokasi. Browser meminta izin sebelum aplikasi membaca lokasi; hasilnya tidak dapat dianggap bukti anti-kecurangan."],
  ["Haversine", "Rumus untuk memperkirakan jarak antara dua titik koordinat di permukaan bumi."],
  ["Hak akses / permission", "Izin yang menentukan menu dan tindakan operasional yang dapat digunakan akun karyawan."],
  ["Idempotensi", "Sifat suatu operasi yang jika dikirim ulang dengan ID yang sama tidak menggandakan hasilnya, misalnya tidak mencatat pembayaran dua kali."],
  ["Ledger", "Buku catatan transaksi yang disimpan satu per satu. Riwayat kas menjadi dasar untuk melihat total pemasukan dan pengeluaran."],
  ["Manifest", "Berkas yang memberi tahu perangkat nama, warna, ikon, dan alamat awal aplikasi saat dipasang."],
  ["Monorepo", "Satu repositori yang menampung beberapa aplikasi dan paket kode bersama."],
  ["Omzet", "Jumlah pemasukan penjualan pada periode tertentu. Omzet bukan laba karena belum dikurangi biaya."],
  ["npm workspace", "Fitur npm untuk mengelola beberapa proyek dalam satu monorepo dan memasang dependency bersama."],
  ["Pembayaran awal / DP", "Uang muka yang dibayar pelanggan untuk pesanan. Pembayaran berikutnya dicatat sebagai transaksi kas tersendiri."],
  ["PWA (Progressive Web App)", "Aplikasi web yang dapat dipasang ke layar utama dan dibuka seperti aplikasi. PWA ini tetap membutuhkan internet untuk layanan Firebase."],
  ["Service worker", "Skrip browser yang mengelola cache file aplikasi dan membantu aplikasi dibuka dengan lebih cepat. Data transaksi tetap berasal dari Firebase."],
  ["Secondary Firebase App", "Instance Firebase tambahan yang dipakai owner ketika membuat akun staff supaya sesi login owner yang sedang aktif tidak terganti."],
  ["Transaksi Firestore", "Sekumpulan perubahan database yang disimpan bersama-sama atau dibatalkan bersama jika salah satunya gagal."],
  ["Supplier", "Pemasok barang yang menyediakan stok untuk toko."],
  ["Unsigned preset", "Pengaturan Cloudinary untuk unggahan tanpa tanda tangan server. Gunakan preset khusus aplikasi dan batasi jenis serta ukuran file."],
  ["Variabel lingkungan (.env)", "Pengaturan lokal untuk menghubungkan aplikasi ke layanan seperti Firebase. Nilainya ikut tertanam di aplikasi web saat build; jangan taruh kata sandi atau kunci rahasia di dalamnya."],
  ["Vite", "Alat untuk menjalankan aplikasi web saat dikembangkan dan membuat berkas siap deploy."],
  ["Web App Firebase config", "Identitas proyek Firebase untuk menghubungkan aplikasi web. API key Firebase untuk browser bukan kata sandi, tetapi akses data tetap harus dijaga dengan Firestore Rules."],
  ["Zona waktu perangkat", "Waktu lokal pada perangkat yang dipakai untuk tanggal laporan kas dan siklus tugas. Pastikan tanggal dan zona waktunya benar."]
] as const;

const ownerSteps = [
  "Masuk dengan akun owner yang sudah dibuat di Firebase. Tidak ada tombol pendaftaran publik.",
  "Buka Manajemen karyawan untuk membuat akun staff, mengisi kontak, lalu centang izin modul yang dibutuhkan.",
  "Buka Presensi & lokasi untuk menyimpan titik toko, radius, dan jenis presensi. Izinkan browser mengambil lokasi jika memakai tombol lokasi saat ini.",
  "Buka Manajemen tugas untuk memberikan tugas rutin atau dadakan. Unduh PDF rincian tugas, lalu buka draft Zoho Mail untuk mengirimkannya; lampirkan PDF secara manual. Periksa antrean review untuk menyetujui bukti atau menulis catatan revisi.",
  "Buka Operasional untuk mencatat kas, mengelola stok, menerima servis, mencatat order pelanggan, dan membuat order supplier.",
  "Catat pembayaran servis ketika statusnya Selesai atau Diambil. Untuk order pelanggan, catat setiap DP/cicilan; ubah ke Siap diambil dan lunasi tagihan sebelum menyerahkan barang.",
  "Tandai order supplier Diterima hanya setelah barang benar-benar sampai. Aplikasi lalu memperbarui pengeluaran kas dan stok dalam satu transaksi."
];

const staffSteps = [
  "Masuk menggunakan email dan kata sandi yang diberikan owner. Jika akun belum dapat masuk, minta owner memeriksa profil dan status akun.",
  "Lihat Beranda untuk mengetahui menu yang diizinkan. Menu operasional mengikuti hak akses dari owner.",
  "Izinkan akses lokasi saat dibutuhkan. Jika perangkat berada dalam radius toko dan masih ada presensi yang perlu dicatat, aplikasi akan membuka halaman Presensi.",
  "Pilih jenis presensi yang tersedia lalu tekan tombol presensi. Periksa indikator jarak dan status kiriman.",
  "Buka Tugas saya untuk membaca instruksi. Selesaikan pekerjaan, unggah foto bukti, dan tulis catatan sebelum mengirim untuk ditinjau.",
  "Jika tugas dikembalikan untuk revisi, baca catatan owner, perbaiki pekerjaan, lalu kirim bukti terbaru.",
  "Gunakan modul lain hanya untuk pekerjaan yang menjadi izin Anda. Hubungi owner bila menu yang diperlukan belum tersedia."
];

export function GuidePage({ audience }: GuidePageProps) {
  const [search, setSearch] = useState("");
  const terms = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("id");
    if (!query) return glossary;
    return glossary.filter(([term, definition]) =>
      term.toLocaleLowerCase("id").includes(query)
      || definition.toLocaleLowerCase("id").includes(query)
    );
  }, [search]);
  const steps = audience === "owner" ? ownerSteps : staffSteps;
  const roleLabel = audience === "owner" ? "Owner" : "Karyawan";

  return (
    <motion.div className="page-stack guide-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> PUSAT BANTUAN</div>
          <h1>Panduan & istilah<span className="brand-accent">.</span></h1>
          <p className="muted">Petunjuk praktis untuk menggunakan portal {roleLabel} Wawancellcomp.</p>
        </div>
        <span className="role-pill"><UserRound size={14} /> Panduan {roleLabel}</span>
      </section>

      <section className="guide-install-card glass-panel">
        <span className="quick-icon"><Smartphone size={19} /></span>
        <div>
          <strong>Pasang aplikasi di perangkat</strong>
          <p className="muted">Android dan komputer: buka menu browser lalu pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>. iPhone/iPad: buka portal di Safari, tekan Bagikan, lalu pilih <b>Tambahkan ke Layar Utama</b>. Instalasi memerlukan situs melalui HTTPS.</p>
        </div>
      </section>

      <section className="employee-section">
        <div className="section-title-row"><div><h2>Langkah penggunaan</h2><p className="muted">Urutan singkat sesuai peran Anda.</p></div></div>
        <ol className="guide-steps">
          {steps.map((step, index) => (
            <li className="guide-step glass-panel" key={step}>
              <span className="guide-step-number">{String(index + 1).padStart(2, "0")}</span>
              <p>{step}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="employee-section">
        <div className="section-title-row"><div><h2>Kamus istilah</h2><p className="muted">{glossary.length} istilah teknologi dan operasional dengan penjelasan sederhana.</p></div></div>
        <label className="guide-search">
          <Search size={16} aria-hidden="true" />
          <span className="sr-only">Cari istilah</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari istilah, misalnya Firestore..." />
        </label>
        {terms.length === 0 ? (
          <div className="empty-state glass-panel"><div className="empty-icon"><BookOpen size={22} /></div><h3>Istilah tidak ditemukan</h3><p className="muted">Coba kata kunci yang berbeda.</p></div>
        ) : (
          <dl className="glossary-grid">
            {terms.map(([term, definition]) => (
              <div className="glossary-card glass-panel" key={term}>
                <dt>{term}</dt>
                <dd>{definition}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </motion.div>
  );
}
