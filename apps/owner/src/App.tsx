import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  BadgeCheck,
  BookOpen,
  Boxes,
  BriefcaseBusiness,
  CalendarCheck,
  ClipboardList,
  CircleDollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ShieldCheck,
  MapPin,
  Users,
  X
} from "lucide-react";
import { GuidePage, LoginPage, OperationsWorkspace, ThemeToggle, useAuth } from "@wawancellcomp/shared";
import { EmployeeManagement } from "./features/employees/EmployeeManagement";
import { AttendanceSettingsPage } from "./features/attendance/AttendanceSettings";
import { OwnerTasks } from "./features/tasks/OwnerTasks";

type OwnerSection = "overview" | "employees" | "attendance" | "tasks" | "operations" | "guide";

export default function App() {
  const { user, profile, loading, logout, error } = useAuth();
  const [section, setSection] = useState<OwnerSection>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  if (loading) {
    return <div className="full-screen-loader"><span className="loader-ring" />Memuat sesi...</div>;
  }

  if (!user) {
    return <LoginPage audience="owner" subtitle="Kelola operasional usaha dalam satu ruang." />;
  }

  if (!profile || profile.accountType !== "owner") {
    return (
      <main className="access-denied">
        <div className="glass-panel access-card">
          <ShieldCheck size={30} />
          <h1>Akses owner diperlukan</h1>
          <p className="muted">{error || "Akun ini belum terdaftar sebagai owner. Hubungi administrator."}</p>
          <p className="muted">
            Email: <code>{user.email ?? "Tidak tersedia"}</code><br />
            UID: <code>{user.uid}</code>
          </p>
          <button className="secondary-button" onClick={() => void logout()}><LogOut size={16} /> Keluar</button>
        </div>
      </main>
    );
  }

  const navItems = [
    { id: "overview" as const, label: "Ringkasan", icon: LayoutDashboard },
    { id: "employees" as const, label: "Manajemen karyawan", icon: Users },
    { id: "attendance" as const, label: "Presensi & lokasi", icon: MapPin },
    { id: "tasks" as const, label: "Manajemen tugas", icon: ClipboardList },
    { id: "operations" as const, label: "Operasional", icon: Boxes },
    { id: "guide" as const, label: "Panduan & istilah", icon: BookOpen }
  ];
  const sectionLabels: Record<OwnerSection, string> = {
    overview: "Ringkasan",
    employees: "Karyawan",
    attendance: "Presensi & lokasi",
    tasks: "Manajemen tugas",
    operations: "Modul operasional",
    guide: "Panduan & istilah"
  };

  return (
    <div className="app-shell">
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.button
            className="mobile-backdrop"
            aria-label="Tutup menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
      </AnimatePresence>
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <a className="brand-lockup sidebar-brand" href="#">
          <span className="brand-mark"><BriefcaseBusiness size={19} /></span>
          <span>WAWAN<span className="brand-accent">CELL</span></span>
        </a>
        <div className="sidebar-caption">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Navigasi owner">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-link ${section === id ? "nav-link-active" : ""}`}
              onClick={() => { setSection(id); setMobileMenuOpen(false); }}
            >
              <Icon size={18} /><span>{label}</span>
              {id === "employees" && <ArrowUpRight size={14} className="nav-trailing" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="account-chip">
            <div className="avatar">{(profile.name || "O").slice(0, 1).toUpperCase()}</div>
            <div className="account-copy"><strong>{profile.name || "Owner"}</strong><span>Owner</span></div>
            <BadgeCheck size={16} className="verified-icon" />
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="icon-button mobile-menu-button" onClick={() => setMobileMenuOpen(true)} aria-label="Buka menu">
            <Menu size={19} />
          </button>
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{sectionLabels[section]}</strong></div>
          <div className="topbar-actions"><span className="live-indicator"><i /> Sinkronisasi aktif</span><ThemeToggle /></div>
        </header>
        <div className="content-area">
          {error && <div className="inline-notice" role="alert"><ShieldCheck size={16} /> {error}</div>}
          {section === "overview" ? (
            <OwnerOverview
              name={profile.name || "Owner"}
              onManageEmployees={() => setSection("employees")}
              onManageAttendance={() => setSection("attendance")}
              onManageTasks={() => setSection("tasks")}
              onManageOperations={() => setSection("operations")}
            />
          ) : section === "employees" ? (
            <EmployeeManagement ownerUid={user.uid} />
          ) : section === "attendance" ? (
            <AttendanceSettingsPage ownerUid={user.uid} />
          ) : section === "operations" ? (
            <OperationsWorkspace actorUid={user.uid} actorName={profile.name || "Owner"} owner />
          ) : section === "guide" ? (
            <GuidePage audience="owner" />
          ) : (
            <OwnerTasks ownerUid={user.uid} onOpenOperations={() => setSection("operations")} />
          )}
        </div>
      </main>
    </div>
  );
}

interface OwnerOverviewProps {
  name: string;
  onManageEmployees: () => void;
  onManageAttendance: () => void;
  onManageTasks: () => void;
  onManageOperations: () => void;
}

function OwnerOverview({ name, onManageEmployees, onManageAttendance, onManageTasks, onManageOperations }: OwnerOverviewProps) {
  const hour = new Date().getHours();
  const greeting = hour < 11 ? "Selamat pagi" : hour < 15 ? "Selamat siang" : hour < 19 ? "Selamat sore" : "Selamat malam";

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> OWNER CONSOLE</div>
          <h1>{greeting}, {name}<span className="brand-accent">.</span></h1>
          <p className="muted">Semua operasional dimulai dari sini.</p>
        </div>
        <button className="primary-button" onClick={onManageEmployees}><Plus size={17} /> Tambah karyawan</button>
      </section>

      <section className="welcome-panel glass-panel">
        <div className="welcome-copy">
          <div className="welcome-icon"><Activity size={20} /></div>
          <div className="eyebrow">RUANG KENDALI USAHA</div>
          <h2>Bisnis lebih teratur,<br /><span className="brand-accent">mulai dari tim yang tepat.</span></h2>
          <p className="muted">Atur akses dan tanggung jawab setiap karyawan langsung dari satu tempat.</p>
          <button className="text-button" onClick={onManageEmployees}>Kelola tim <ArrowUpRight size={16} /></button>
        </div>
        <div className="welcome-visual" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="visual-core"><CircleDollarSign size={39} /></div>
          <span className="visual-spark spark-one" /><span className="visual-spark spark-two" />
        </div>
      </section>

      <div className="section-title-row"><div><h2>Mulai kelola</h2><p className="muted">Akses cepat ke alat utama Anda.</p></div></div>
      <section className="quick-grid">
        <button className="quick-card glass-panel" onClick={onManageEmployees}>
          <span className="quick-icon"><Users size={19} /></span>
          <span><strong>Manajemen karyawan</strong><small>Atur akun, peran, dan hak akses</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageAttendance}>
          <span className="quick-icon"><CalendarCheck size={19} /></span>
          <span><strong>Pengaturan presensi</strong><small>Lokasi toko, radius, dan jenis presensi</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageTasks}>
          <span className="quick-icon"><ClipboardList size={19} /></span>
          <span><strong>Manajemen tugas</strong><small>Buat tugas dan tinjau bukti karyawan</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageOperations}>
          <span className="quick-icon"><CircleDollarSign size={19} /></span>
          <span><strong>Modul operasional</strong><small>Kas, stok, servis, dan pemesanan</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
      </section>
    </motion.div>
  );
}
