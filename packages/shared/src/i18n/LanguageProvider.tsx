import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type AppLanguage = "en" | "id";

const translations: Record<string, string> = {
  "WORKSPACE": "WORKSPACE",
  "MENU OPERASIONAL": "OPERATIONS MENU",
  "PORTAL OWNER": "OWNER PORTAL",
  "PORTAL STAFF": "STAFF PORTAL",
  "Ringkasan": "Overview",
  "Manajemen karyawan": "Staff management",
  "Presensi & lokasi": "Attendance & location",
  "Manajemen tugas": "Task management",
  "Operasional": "Operations",
  "Modul operasional": "Operations modules",
  "Panduan & istilah": "Guides & glossary",
  "Panduan": "Guides",
  "Profil saya": "My profile",
  "Beranda": "Home",
  "Tugas saya": "My tasks",
  "Presensi": "Attendance",
  "Lihat Saldo/Omzet Kas": "View cash balance/revenue",
  "Input Kas": "Record cash",
  "Kelola Stok": "Manage inventory",
  "Kelola Servis": "Manage services",
  "Kelola Order Pesanan": "Manage customer orders",
  "Kelola Order Belanja": "Manage purchase orders",
  "Faktur": "Invoices",
  "Buat, cetak, dan lihat riwayat faktur": "Create, print, and review invoices",
  "Aplikasi faktur Wawancellcomp": "Wawancellcomp invoice app",
  "Faktur tersinkron melalui Firestore. Cadangan lokal otomatis dibuat saat faktur baru pertama kali ditambahkan setiap hari; JSON dapat diunduh atau diimpor sebagai cadangan.": "Invoices sync through Firestore. A local backup is automatically created when the first new invoice is added each day; JSON backups can be downloaded or imported.",
  "Memuat faktur dari Firebase...": "Loading invoices from Firebase...",
  "Keluar": "Log out",
  "Workspace": "Workspace",
  "Sinkronisasi aktif": "Sync active",
  "Akses tersinkron": "Access synced",
  "Aktifkan mode terang": "Enable light mode",
  "Aktifkan mode gelap": "Enable dark mode",
  "Halo,": "Hello,",
  "Selamat bekerja. Berikut akses operasional yang tersedia untuk Anda.": "Welcome. Here are the operational tools available to you.",
  "Menu yang tersedia": "Available menus",
  "Daftar ini mengikuti hak akses dari owner secara langsung.": "This list follows the permissions assigned by the owner.",
  "Catat kehadiran di area toko": "Record attendance at the store",
  "Lihat dan kirim bukti pekerjaan": "View tasks and submit work evidence",
  "Buka modul operasional": "Open operations module",
  "Akses hanya diberikan oleh administrator Wawancellcomp.": "Access is provided by a Wawancellcomp administrator.",
  "Selamat datang": "Welcome",
  "Email": "Email",
  "Kata sandi": "Password",
  "Kata sandi awal": "Initial password",
  "Masukkan kata sandi": "Enter your password",
  "Masuk ke akun": "Sign in",
  "Memverifikasi...": "Signing in...",
  "nama@email.com": "name@email.com",
  "Ganti kata sandi": "Change password",
  "Kata sandi saat ini": "Current password",
  "Kata sandi baru": "New password",
  "Ulangi kata sandi baru": "Confirm new password",
  "Tampilkan kata sandi": "Show password",
  "Sembunyikan kata sandi": "Hide password",
  "Bergabung sejak": "Joined",
  "Belum tersedia": "Not available",
  "Belum diatur": "Not set",
  "Profil karyawan": "Staff profile",
  "Profil owner": "Owner profile",
  "Profil saya.": "My profile.",
  "Kelola informasi pribadi, pantau aktivitas, dan keamanan akun Anda.": "Manage personal information, review activity, and secure your account.",
  "Foto sampul": "Cover photo",
  "Ubah sampul": "Change cover",
  "Ubah foto profil": "Change profile photo",
  "Hapus foto profil": "Remove profile photo",
  "Hapus foto sampul": "Remove cover photo",
  "Mengunggah...": "Uploading...",
  "Informasi pribadi": "Personal information",
  "Perbarui kontak dan detail profil Anda.": "Update your contact details and profile information.",
  "Nama lengkap": "Full name",
  "Titel / ringkasan profesional": "Title / professional summary",
  "Nomor WhatsApp": "WhatsApp number",
  "Alamat": "Address",
  "Tanggal lahir": "Date of birth",
  "Kontak darurat": "Emergency contact",
  "Hanya digunakan bila ada keperluan mendesak.": "Used only in an emergency.",
  "Nama kontak": "Contact name",
  "Nomor kontak darurat": "Emergency contact number",
  "Media sosial": "Social media",
  "Tambahkan hingga enam akun sosial atau portofolio.": "Add up to six social or portfolio accounts.",
  "Tambah": "Add",
  "Belum ada akun media sosial ditambahkan.": "No social accounts have been added.",
  "Platform": "Platform",
  "Username atau tautan": "Username or link",
  "Simpan profil": "Save profile",
  "Profil berhasil disimpan dan tersinkron.": "Profile saved and synced.",
  "Informasi pekerjaan": "Work information",
  "Ditetapkan oleh Owner.": "Managed by the owner.",
  "Jabatan / peran": "Position / role",
  "Email akun": "Account email",
  "Keamanan akun": "Account security",
  "Ganti kata sandi akun secara mandiri.": "Change your password securely.",
  "Kata sandi minimal 6 karakter. Anda akan diminta memasukkan kata sandi saat ini untuk verifikasi.": "Use at least 6 characters. Your current password is required for verification.",
  "Hari hadir bulan ini": "Attendance days this month",
  "Tugas diberikan": "Assigned tasks",
  "Menunggu review": "Awaiting review",
  "Tugas selesai": "Completed tasks",
  "Perlu revisi": "Needs revision",
  "Total catatan presensi": "Attendance records",
  "Ringkasan aktivitas": "Activity summary",
  "Diperbarui otomatis dari data presensi dan tugas.": "Automatically updated from attendance and task records.",
  "Belum ada riwayat presensi atau tugas yang tercatat.": "No attendance or task history has been recorded yet.",
  "Jenis tugas": "Task type",
  "Tugas rutin": "Recurring task",
  "Frekuensi": "Frequency",
  "Harian": "Daily",
  "Mingguan": "Weekly",
  "Bulanan": "Monthly",
  "Tahunan": "Yearly",
  "Tanggal tenggat pertama": "First due date",
  "Waktu tenggat": "Due time",
  "Prioritas": "Priority",
  "Tinggi": "High",
  "Sedang": "Medium",
  "Rendah": "Low",
  "Tugaskan kepada": "Assign to",
  "Pilih karyawan": "Select staff",
  "Nama tugas": "Task name",
  "Instruksi (opsional)": "Instructions (optional)",
  "Buat tugas baru": "Create a task",
  "Tugas rutin akan muncul kembali sesuai frekuensi yang dipilih.": "Recurring tasks repeat at the selected frequency.",
  "Tugaskan": "Assign task",
  "Membuat tugas...": "Creating task...",
  "PDF tugas": "Task PDF",
  "Unduh PDF": "Download PDF",
  "Zoho Mail": "Zoho Mail",
  "Buka Zoho Mail": "Open Zoho Mail",
  "Tindakan email tugas": "Task email actions",
  "Draft revisi siap": "Revision draft ready",
  "Rincian tugas siap": "Task details ready",
  "Unduh PDF untuk dilampirkan, lalu buka draft Zoho Mail yang sudah terisi.": "Download the PDF to attach, then open the pre-filled Zoho Mail draft.",
  "Tutup tindakan email": "Close email actions",
  "Tugas berhasil diberikan kepada": "Task assigned to",
  "Tugas gagal dibuat. Detail:": "Could not create task. Details:",
  "Tugas aktif": "Active tasks",
  "Tugas rutin dan dadakan yang telah ditugaskan.": "Recurring and one-off tasks assigned to staff.",
  "Tugas dadakan": "Ad-hoc Task",
  "AD-HOC": "AD-HOC",
  "DADAKAN": "AD-HOC",
  "TUGAS TIM": "TEAM TASKS",
  "Manajemen tugas.": "Task management.",
  "Jadwalkan pekerjaan, pantau bukti, dan tinjau hasil dari tim.": "Schedule work, track evidence, and review team submissions.",
  "Antrean review": "Review queue",
  "Tinjau foto bukti dan catatan yang dikirim karyawan.": "Review evidence photos and staff notes.",
  "Antrean review kosong": "Review queue is empty",
  "Tugas yang menunggu persetujuan akan muncul di sini.": "Tasks awaiting approval will appear here.",
  "Belum ada tugas aktif": "No active tasks",
  "Buat tugas pertama untuk anggota tim Anda.": "Create the first task for your team.",
  "Buka operasional": "Open operations",
  "menunggu review": "awaiting review",
  "Tugas dadakan:": "Ad-hoc Task:",
  "Tugas dadakan baru:": "New ad-hoc task:",
  "Daftar": "List",
  "Hari ini": "Today",
  "Sebelumnya": "Previous",
  "Berikutnya": "Next",
  "Tenggat belum diatur": "Due date not set",
  "Tenggat pertama:": "First due:",
  "Simpan": "Save",
  "Batal": "Cancel",
  "RUTIN": "RECURRING",
  "Aktif": "Active",
  "Akun belum diaktifkan": "Account not activated",
  "Profil tidak dapat dimuat.": "The profile could not be loaded.",
  "Data akan muncul di sini setelah dicatat.": "Data will appear here once recorded.",
  "Akun": "Account"
  ,"Pemilik": "Owner"
  ,"Staf": "Staff"
  ,"Tinjauan operasional": "Operations overview"
  ,"Tinjauan presensi": "Attendance overview"
  ,"Halo": "Hello"
  ,"Mode demo": "DEMO MODE"
  ,"Navigasi demo": "Demo navigation"
  ,"Workspace demo": "Demo workspace"
  ,"Keluar dari demo": "Exit demo"
  ,"Mode demo — data contoh saja. Perubahan tidak disimpan ke Firebase.": "Demo mode — sample data only. Changes are not saved to Firebase."
  ,"Jelajahi antarmuka dengan informasi contoh. Tidak ada perubahan pada data bisnis aktif.": "Explore the interface with example information. Nothing here changes live business data."
  ,"Staf servis": "Service staff"
  ,"Area toko terdeteksi · 12 m": "Store area detected · 12 m away"
  ,"Presensi contoh tercatat": "Sample attendance recorded"
  ,"Saldo kas": "Cash balance"
  ,"Stok menipis": "Low stock"
  ,"Antrean servis": "Service queue"
  ,"Pesanan pelanggan": "Customer orders"
  ,"Anggota tim": "Team members"
  ,"Tugas untuk ditinjau": "Tasks to review"
  ,"Tugas hari ini": "Tasks today"
  ,"Jarak toko": "Store distance"
  ,"Tugas terbaru": "Recent tasks"
  ,"Contoh tugas untuk demo ini.": "Example tasks for this demo."
  ,"Lihat tugas": "View tasks"
  ,"Rapikan meja servis": "Organize the service counter"
  ,"Rutin · Harian": "Recurring · Daily"
  ,"Sedang dikerjakan": "In progress"
  ,"Siapkan stok mingguan": "Prepare the weekly stock count"
  ,"Rapat · Satu kali": "Meeting · One-time"
  ,"Tenggat hari ini": "Due today"
  ,"Cek pengambilan perangkat pelanggan": "Check customer device pickups"
  ,"Menunggu persetujuan": "Awaiting approval"
  ,"Rp 8.450.000": "Rp 8,450,000"
  ,"2 barang": "2 items"
  ,"4 perangkat": "4 devices"
  ,"3 aktif": "3 active"
  ,"Tidak tercatat": "Not recorded"
  ,"Pemilik Demo": "Demo Owner"
  ,"Staf Demo": "Demo Staff"
  ,"Semua operasional dimulai dari sini.": "All operations start here."
  ,"Tambah karyawan": "Add employee"
  ,"RUANG KENDALI USAHA": "BUSINESS CONTROL ROOM"
  ,"Bisnis lebih teratur,": "A more organized business,"
  ,"mulai dari tim yang tepat.": "starts with the right team."
  ,"Atur akses dan tanggung jawab setiap karyawan langsung dari satu tempat.": "Manage each employee's access and responsibilities in one place."
  ,"Kelola tim": "Manage team"
  ,"Mulai kelola": "Get started"
  ,"Akses cepat ke alat utama Anda.": "Quick access to your essential tools."
  ,"Atur akun, peran, dan hak akses": "Manage accounts, roles, and permissions"
  ,"Pengaturan presensi": "Attendance settings"
  ,"Lokasi toko, radius, dan jenis presensi": "Store location, radius, and attendance types"
  ,"Buat tugas dan tinjau bukti karyawan": "Create tasks and review staff submissions"
  ,"Kas, stok, servis, dan pemesanan": "Cash, inventory, services, and orders"
  ,"Rapat": "Meeting"
  ,"TUGAS LANGSUNG": "AD-HOC TASK"
  ,"RAPAT": "MEETING"
  ,"Tugas Langsung": "Ad-hoc Task"
  ,"Tugas rutin dan Tugas Langsung yang telah ditugaskan.": "Recurring and ad-hoc tasks assigned to staff."
  ,"Tampilan tugas": "Task view"
  ,"Prioritas tinggi": "High priority"
  ,"Tenggat dekat": "Deadline approaching"
  ,"Terlambat": "Overdue"
  ,"Periode sebelumnya": "Previous period"
  ,"Periode berikutnya": "Next period"
  ,"Legenda kalender": "Calendar legend"
  ,"tugas lama belum memiliki tenggat, sehingga hanya terlihat pada tampilan daftar.": "older tasks have no deadline and are only visible in list view."
  ,"Periode": "Period"
  ,"Rutin": "Recurring"
  ,"TUGAS SAYA": "MY TASKS"
  ,"Daftar tugas": "My task list"
  ,"Unggah foto bukti dan catatan singkat untuk menyelesaikan tugas.": "Upload a proof photo and short note to complete each task."
  ,"tugas": "tasks"
  ,"Tugas gagal dimuat": "Could not load tasks"
  ,"Memuat tugas...": "Loading tasks..."
  ,"Belum ada tugas": "No tasks yet"
  ,"Tugas dari owner akan muncul di halaman ini.": "Tasks assigned by the owner will appear here."
  ,"Belum dikerjakan": "Not started"
  ,"Revisi dari owner": "Revision requested"
  ,"Lihat foto bukti": "View proof photo"
  ,"Bukti sudah diterima dan menunggu review.": "Evidence received and awaiting review."
  ,"Disetujui owner.": "Approved by owner."
  ,"Foto bukti": "Proof photo"
  ,"wajib": "required"
  ,"maks. 10 MB": "max. 10 MB"
  ,"Pilih atau ambil foto bukti": "Choose or take a proof photo"
  ,"Catatan singkat": "Short note"
  ,"Jelaskan hasil pekerjaan secara singkat": "Briefly describe the completed work"
  ,"Foto diunggah ke penyimpanan Cloudinary.": "Photos are uploaded to Cloudinary."
  ,"Mengirim bukti...": "Submitting evidence..."
  ,"Kirim ulang untuk review": "Resubmit for review"
  ,"Kirim bukti tugas": "Submit task evidence"
  ,"DETAIL TUGAS": "TASK DETAILS"
  ,"Tidak ada instruksi tambahan.": "No additional instructions."
  ,"Karyawan": "Staff member"
  ,"Tanpa kategori": "Uncategorized"
  ,"Tenggat": "Due"
  ,"Masuk untuk mengakses tugas operasional Anda.": "Sign in to access your operational tasks."
  ,"Kelola operasional usaha dalam satu ruang.": "Manage business operations in one place."
  ,"Jelajahi demo tamu": "Explore guest demo"
  ,"Demo hanya menggunakan data contoh lokal dan tidak menyimpan perubahan.": "The demo uses local sample data only and does not save changes."
  ,"atau": "or"
  ,"Memeriksa...": "Checking..."
  ,"Ditolak di browser": "Blocked by browser"
  ,"Tidak didukung browser": "Not supported by this browser"
  ,"Belum diizinkan": "Not granted"
  ,"Status izin tidak dapat diperiksa browser. Gunakan tombol aktivasi untuk menguji izin.": "Browser permission status could not be checked. Use the activation button to test access."
  ,"Lokasi tidak dapat diakses. Periksa izin lokasi browser.": "Location is unavailable. Check your browser's location permissions."
  ,"Contact Picker berhasil diuji. Data kontak tidak disimpan.": "Contact Picker test succeeded. Contact details are not saved."
  ,"Lokasi (GPS)": "Location (GPS)"
  ,"Dipakai untuk memeriksa jarak presensi dari toko.": "Used to check attendance distance from the store."
  ,"Aktifkan lokasi": "Enable location"
  ,"Kamera": "Camera"
  ,"Dipakai saat mengambil foto bukti tugas. Kamera langsung ditutup setelah uji izin.": "Used to take task evidence photos. The camera closes immediately after the permission test."
  ,"Aktifkan kamera": "Enable camera"
  ,"Mikrofon": "Microphone"
  ,"Izin opsional untuk kebutuhan fitur suara di masa mendatang.": "Optional permission for future voice features."
  ,"Aktifkan mikrofon": "Enable microphone"
  ,"Kontak": "Contacts"
  ,"Uji pemilih kontak bawaan browser. Data yang dipilih tidak disimpan.": "Test the browser's built-in contact picker. Selected data is not saved."
  ,"Contact Picker tersedia di Chrome Android; browser ini belum mendukungnya.": "Contact Picker is available in Chrome on Android; this browser does not support it."
  ,"Uji pilih kontak": "Test contact picker"
  ,"Tidak didukung": "Not supported"
  ,"Izin perangkat": "Device permissions"
  ,"PENGATURAN PERANGKAT": "DEVICE PERMISSIONS"
  ,"Izin yang dibutuhkan": "Required permissions"
  ,"Tutup pengaturan izin": "Close permission settings"
  ,"Izin hanya diminta setelah Anda menekan tombol aktivasi. Anda bisa mengubahnya kapan saja dari pengaturan browser.": "Permissions are requested only after you select an activation button. You can change them anytime in browser settings."
  ,"Kontak tidak disimpan dan izin perangkat dapat dicabut kembali di browser.": "Contacts are not saved, and device permissions can be revoked in browser settings."
  ,"Selesai": "Done"
  ,"Permintaan izin tidak berhasil. Periksa pengaturan browser dan coba lagi.": "Permission request failed. Check your browser settings and try again."
  ,"RUANG KERJA ANDA": "YOUR WORKSPACE"
  ,"Fokus pada pekerjaan,": "Focus on the work,"
  ,"semua akses sudah siap.": "your access is ready."
  ,"Presensi dan tugas selalu tersedia": "Attendance and tasks are always available"
  ,"modul sesuai izin owner.": "modules assigned by the owner."
  ,"Presensi dan tugas tersedia. Minta owner untuk memberikan akses modul operasional lainnya.": "Attendance and tasks are available. Ask the owner for access to other operational modules."
  ,"Kelola informasi dan keamanan akun": "Manage account information and security"
  ,"STAFF WORKSPACE": "STAFF WORKSPACE"
  ,"Profil karyawan tidak ditemukan. Minta owner mengatur akses akun Anda.": "Staff profile not found. Ask the owner to set up your access."
  ,"Diterima · Menunggu review": "Received · Awaiting review"
  ,"Catatan karyawan": "Staff note"
  ,"Tidak ada catatan.": "No note."
  ,"Catatan revisi (jika diperlukan)": "Revision note (if needed)"
  ,"Jelaskan perbaikan yang perlu dilakukan": "Describe the changes required"
  ,"Revisi": "Request revision"
  ,"Setujui": "Approve"
  ,"Kirim ke WA": "Send via WhatsApp"
  ,"Ditugaskan kepada": "Assigned to"
  ,"Belum ada bukti yang dikirim untuk periode tenggat ini.": "No evidence was submitted for this due period."
  ,"KEUANGAN HARIAN": "DAILY FINANCE"
  ,"Laporan kas": "Cash report"
  ,"Pemasukan, pengeluaran, saldo, dan omzet harian.": "Daily income, expenses, balance, and revenue."
  ,"Saldo saat ini": "Current balance"
  ,"Pemasukan hari ini": "Income today"
  ,"Pengeluaran hari ini": "Expenses today"
  ,"Izin Anda hanya mengizinkan pencatatan transaksi; saldo dan laporan tidak ditampilkan.": "Your permission allows transaction entry only; balances and reports are hidden."
  ,"Catat transaksi manual": "Record a manual transaction"
  ,"Saldo diperbarui bersama ledger kas secara atomik.": "The balance and cash ledger update atomically."
  ,"Jenis transaksi": "Transaction type"
  ,"Uang masuk": "Income"
  ,"Uang keluar": "Expense"
  ,"Kategori": "Category"
  ,"Contoh: Penjualan": "Example: Sales"
  ,"Nominal (Rp)": "Amount (Rp)"
  ,"Catatan": "Note"
  ,"Keterangan transaksi": "Transaction details"
  ,"Tanggal mengikuti zona waktu perangkat": "Date follows the device time zone"
  ,"Catat transaksi": "Record transaction"
  ,"Riwayat transaksi": "Transaction history"
  ,"Omzet harian adalah total transaksi pemasukan pada hari ini.": "Daily revenue is the total income recorded today."
  ,"transaksi": "transactions"
  ,"Belum ada transaksi kas": "No cash transactions yet"
  ,"INVENTARIS": "INVENTORY"
  ,"Stok barang": "Inventory"
  ,"Pantau harga beli/jual dan ketersediaan barang.": "Track purchase and sale prices and stock availability."
  ,"barang": "items"
  ,"Ubah data barang": "Edit item"
  ,"Tambah barang": "Add item"
  ,"Stok juga diperbarui otomatis saat order belanja diterima dan order pelanggan diserahkan.": "Stock also updates automatically when purchase orders are received and customer orders are handed over."
  ,"Nama barang": "Item name"
  ,"SKU / kode": "SKU / code"
  ,"Harga beli (Rp)": "Purchase price (Rp)"
  ,"Harga jual (Rp)": "Sale price (Rp)"
  ,"Jumlah stok": "Stock quantity"
  ,"Batal ubah": "Cancel edit"
  ,"Badge stok menipis muncul otomatis pada stok ≤ 2.": "A low-stock badge appears automatically when stock is 2 or less."
  ,"Simpan perubahan": "Save changes"
  ,"Daftar stok": "Inventory list"
  ,"Barang stok menipis membutuhkan tindak lanjut.": "Low-stock items need attention."
  ,"Belum ada barang": "No items yet"
  ,"MEJA SERVIS": "SERVICE DESK"
  ,"Catatan servis": "Service records"
  ,"Kelola antrean servis, biaya, status, dan pembayaran.": "Manage the service queue, costs, status, and payments."
  ,"servis": "service tickets"
  ,"ORDER PELANGGAN": "CUSTOMER ORDERS"
  ,"Order pesanan": "Customer orders"
  ,"Catat DP/cicilan dan serahkan barang saat siap.": "Record deposits or installments and hand over items when ready."
  ,"order": "orders"
  ,"PENGADAAN BARANG": "PURCHASING"
  ,"Order belanja": "Purchase orders"
  ,"Catat pembelian stok dari supplier dan terima barang.": "Record supplier stock purchases and receive items."
  ,"Belum ada catatan servis": "No service records yet"
  ,"Belum ada order pelanggan": "No customer orders yet"
  ,"Belum ada order belanja": "No purchase orders yet"
  ,"Tambah karyawan sebelum membuat tugas.": "Add a staff account before creating tasks."
  ,"Tambahkan akun karyawan sebelum membuat tugas.": "Add a staff account before creating tasks."
  ,"Bukti tugas wajib foto dan catatan singkat.": "Task evidence requires a photo and a short note."
  ,"Owner meminta tugas ini diperbaiki.": "The owner requested changes to this task."
  ,"PERMISSIONS": "Permissions"
  ,"Lokasi toko": "Store location"
  ,"Jenis presensi": "Attendance types"
  ,"Tidak ada anggota tim": "No team members"
  ,"Tersimpan": "Saved"
  ,"Profil": "Profile"
  ,"Pengaturan": "Settings"
  ,"Tutup pesan": "Dismiss message"
  ,"Firebase belum dikonfigurasi. Isi konfigurasi di": "Firebase is not configured. Add settings in"
  ,"Riwayat aktivitas": "Activity log"
  ,"Cadangan data": "Data backup"
  ,"Riwayat metadata perubahan operasional, tanpa menyalin data pribadi.": "Metadata history of operational changes, without copying personal data."
  ,"aktivitas terakhir": "recent activities"
  ,"AUDIT OPERASIONAL": "OPERATIONS AUDIT"
  ,"Memuat riwayat aktivitas...": "Loading activity history..."
  ,"Belum ada aktivitas tercatat": "No activity recorded yet"
  ,"Perubahan baru akan muncul di sini.": "New changes will appear here."
  ,"Log ini bersifat append-only di Rules, tetapi bukan audit forensik: aplikasi browser tidak memiliki backend tepercaya.": "Rules make this log append-only, but it is not a forensic audit: the browser app has no trusted backend."
  ,"Dibuat": "Created"
  ,"Diperbarui": "Updated"
  ,"Dihapus": "Deleted"
  ,"Pembayaran dicatat": "Payment recorded"
  ,"Status diubah": "Status changed"
  ,"Stok disesuaikan": "Stock adjusted"
  ,"Barang diterima": "Goods received"
  ,"Bukti dikirim": "Evidence submitted"
  ,"Review tugas": "Task reviewed"
  ,"Hak akses diubah": "Permissions changed"
  ,"Cadangan diekspor": "Backup exported"
  ,"Cadangan dipulihkan": "Backup restored"
  ,"Transaksi kas": "Cash transaction"
  ,"Servis": "Service"
  ,"Order pelanggan": "Customer order"
  ,"Order supplier": "Supplier order"
  ,"Akun karyawan": "Staff account"
  ,"Tugas": "Task"
  ,"Bukti tugas": "Task evidence"
  ,"aktivitas": "activities"
  ,"Waktu tidak tersedia": "Time unavailable"
  ,"KEAMANAN DATA": "DATA SAFETY"
  ,"Ekspor dan pulihkan dokumen Firebase secara manual dari perangkat owner.": "Manually export and restore Firebase documents from the owner's device."
  ,"Proyek": "Project"
  ,"Cadangan JSON berisi data karyawan dan pelanggan tanpa enkripsi. Simpan pada media pribadi yang terlindungi. Firebase Spark tidak menjalankan backup terjadwal; ekspor harus dilakukan dan disimpan owner secara berkala.": "JSON backups contain unencrypted staff and customer data. Store them on protected private media. Firebase Spark does not run scheduled backups; the owner must export and store backups regularly."
  ,"Cadangan JSON berisi data karyawan dan pelanggan tanpa enkripsi. Simpan pada media pribadi yang terlindungi. Ekspor membaca koleksi secara berurutan dan bukan snapshot atomik; perubahan saat ekspor dapat membuat data antar-koleksi tidak sepenuhnya serentak. Backup tidak mencakup akun Firebase Auth atau file Cloudinary. Firebase Spark tidak menjalankan backup terjadwal; ekspor harus dilakukan dan disimpan owner secara berkala.": "JSON backups contain unencrypted staff and customer data. Store them on protected private media. Export reads collections sequentially rather than as an atomic snapshot, so changes during export can make collections inconsistent. Backups exclude Firebase Auth accounts and Cloudinary files. Firebase Spark does not run scheduled backups; the owner must export and store backups regularly."
  ,"Ekspor semua data": "Export all data"
  ,"Membuat file lokal dari profil, presensi, tugas, transaksi, stok, servis, order, faktur, dan log aktivitas.": "Create a local file containing profiles, attendance, tasks, transactions, inventory, services, orders, invoices, and activity logs."
  ,"Ekspor membaca data Firestore dan menggunakan kuota baca proyek.": "Export reads Firestore data and uses the project's read quota."
  ,"Memproses...": "Working..."
  ,"Unduh cadangan JSON": "Download JSON backup"
  ,"dokumen diekspor. Simpan file dengan aman di luar perangkat ini.": "documents exported. Store the file securely outside this device."
  ,"Ekspor cadangan gagal.": "Backup export failed."
  ,"Cadangan valid berisi": "Valid backup contains"
  ,"dokumen.": "documents."
  ,"File cadangan tidak dapat digunakan.": "Backup file cannot be used."
  ,"Pemulihan hanya menambahkan dokumen yang ID-nya belum ada. Dokumen yang sudah ada tidak ditimpa atau dihapus. Lanjutkan?": "Restore only adds documents whose IDs are missing. Existing documents are not overwritten or deleted. Continue?"
  ,"Pemulihan selesai.": "Restore completed."
  ,"dokumen dipulihkan;": "documents restored;"
  ,"dokumen yang sudah ada dilewati.": "existing documents skipped."
  ,"Pemulihan berhenti.": "Restore stopped."
  ,"Sebagian batch mungkin sudah tersimpan; impor ulang file yang sama aman karena dokumen yang ada akan dilewati.": "Some batches may already have been saved; importing the same file again is safe because existing documents are skipped."
  ,"Pulihkan data yang hilang": "Restore missing data"
  ,"Hanya dokumen yang belum ada di Firestore yang ditambahkan. Dokumen aktif tidak akan ditimpa.": "Only documents missing from Firestore are added. Existing records are not overwritten."
  ,"Cadangan hanya dapat dipulihkan ke proyek Firebase asal.": "A backup can only be restored to its original Firebase project."
  ,"Pilih file cadangan": "Choose backup file"
  ,"Pulihkan dokumen yang hilang": "Restore missing documents"
  ,"Faktur adalah dokumen penjualan dan tidak otomatis menambah ledger kas. Catat DP atau pelunasan secara terpisah pada modul kas/order agar tidak terhitung ganda.": "Invoices are sales documents and do not automatically add entries to the cash ledger. Record deposits or payments separately in cash/orders to avoid double counting."
};

interface LanguageContextValue {
  language: AppLanguage;
  setLanguage: (language: AppLanguage) => void;
  t: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(() =>
    localStorage.getItem("wawancellcomp-language") === "id" ? "id" : "en"
  );
  const setLanguage = (nextLanguage: AppLanguage) => {
    localStorage.setItem("wawancellcomp-language", nextLanguage);
    setLanguageState(nextLanguage);
  };
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  const englishToIndonesian = useMemo(
    () => Object.fromEntries(Object.entries(translations).map(([indonesian, english]) => [english, indonesian])),
    []
  );
  const value = useMemo<LanguageContextValue>(() => ({
    language,
    setLanguage,
    t: (text) => language === "en" ? translations[text] ?? text : englishToIndonesian[text] ?? text
  }), [englishToIndonesian, language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within LanguageProvider.");
  return context;
}
