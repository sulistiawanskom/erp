import { useEffect, useState } from "react";
import { motion } from "framer-motion";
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
  ChevronLeft,
  ChevronRight,
  Globe,
  LayoutDashboard,
  LogOut,
  Plus,
  ShieldCheck,
  ShoppingCart,
  MapPin,
  Users,
  UserRound
} from "lucide-react";
import {
  AccountProfile,
  DemoWorkspace,
  DevicePermissionsModal,
  GuidePage,
  LanguageToggle,
  LoginPage,
  OperationsWorkspace,
  PosWorkspace,
  ThemeToggle,
  WebTicketsBridge,
  useAuth,
  useLanguage
} from "@wawancellcomp/shared";
import { EmployeeManagement } from "./features/employees/EmployeeManagement";
import { AttendanceSettingsPage } from "./features/attendance/AttendanceSettings";
import { OwnerTasks } from "./features/tasks/OwnerTasks";

type OwnerSection = "overview" | "employees" | "attendance" | "tasks" | "operations" | "pos" | "webBridge" | "guide" | "profile";

export default function App() {
  const { user, profile, loading, logout, error, demoAudience } = useAuth();
  const { t } = useLanguage();
  const [section, setSection] = useState<OwnerSection>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("wawancellcomp-owner-sidebar-collapsed") === "true");

  useEffect(() => {
    localStorage.setItem("wawancellcomp-owner-sidebar-collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  if (demoAudience === "owner") {
    return <DemoWorkspace audience="owner" onExit={() => void logout()} />;
  }

  if (loading) {
    return <div className="full-screen-loader"><span className="loader-ring" />{t("Memuat sesi...")}</div>;
  }

  if (!user) {
    return <LoginPage audience="owner" subtitle="Kelola operasional usaha dalam satu ruang." />;
  }

  if (!profile || profile.accountType !== "owner") {
    return (
      <main className="access-denied">
        <div className="glass-panel access-card">
          <ShieldCheck size={30} />
          <h1>{t("Akses owner diperlukan")}</h1>
          <p className="muted">{error || t("Akun ini belum terdaftar sebagai owner. Hubungi administrator.")}</p>
          <p className="muted">
            {t("Email")}: <code>{user.email ?? t("Tidak tersedia")}</code><br />
            UID: <code>{user.uid}</code>
          </p>
          <button className="secondary-button" onClick={() => void logout()}><LogOut size={16} /> {t("Keluar")}</button>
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
    { id: "pos" as const, label: "POS", icon: ShoppingCart },
    { id: "webBridge" as const, label: "Order Web", icon: Globe },
    { id: "guide" as const, label: "Panduan & istilah", icon: BookOpen },
    { id: "profile" as const, label: "Profil saya", icon: UserRound }
  ];
  const sectionLabels: Record<OwnerSection, string> = {
    overview: t("Ringkasan"),
    employees: t("Manajemen karyawan"),
    attendance: t("Presensi & lokasi"),
    tasks: t("Manajemen tugas"),
    operations: t("Modul operasional"),
    pos: t("POS"),
    webBridge: t("Order Web"),
    guide: t("Panduan & istilah"),
    profile: t("Profil saya")
  };

  return (
    <div className={`app-shell ${sidebarCollapsed ? "app-shell-collapsed" : ""}`}>
      <motion.aside
        className={`sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
        animate={{ width: sidebarCollapsed ? 76 : 250 }}
        transition={{ duration: 0.22, ease: "easeInOut" }}
      >
        <div className="sidebar-header">
          <a className="brand-lockup sidebar-brand" href="#">
            <span className="brand-mark"><BriefcaseBusiness size={19} /></span>
            <span className="sidebar-brand-text">WAWAN<span className="brand-accent">CELL</span></span>
          </a>
          <button
            type="button"
            className="icon-button sidebar-collapse-button"
            aria-label={sidebarCollapsed ? "Perluas sidebar" : "Kecilkan sidebar"}
            title={sidebarCollapsed ? "Perluas sidebar" : "Kecilkan sidebar"}
            onClick={() => setSidebarCollapsed((current) => !current)}
          >
            {sidebarCollapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
        </div>
        <div className="sidebar-caption">{t("WORKSPACE")}</div>
        <nav className="sidebar-nav" aria-label="Navigasi owner">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-link ${section === id ? "nav-link-active" : ""}`}
              title={sidebarCollapsed ? t(label) : undefined}
              onClick={() => setSection(id)}
            >
              <Icon size={18} /><span>{t(label)}</span>
              {id === "employees" && <ArrowUpRight size={14} className="nav-trailing" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="account-chip">
            <div className="avatar">{(profile.name || "O").slice(0, 1).toUpperCase()}</div>
            <div className="account-copy"><strong>{profile.name || t("Owner")}</strong><span>{t("Owner")}</span></div>
            <BadgeCheck size={16} className="verified-icon" />
          </div>
          <button type="button" className="secondary-button sidebar-logout" onClick={() => void logout()}>
            <LogOut size={15} /><span>{t("Keluar")}</span>
          </button>
        </div>
      </motion.aside>

      <main className={`main-panel ${sidebarCollapsed ? "main-panel-collapsed" : ""}`}>
        <header className="topbar">
          <div className="breadcrumb"><span>{t("Workspace")}</span><span className="breadcrumb-separator">/</span><strong>{sectionLabels[section]}</strong></div>
          <div className="topbar-actions">
            <span className="live-indicator"><i /> {t("Sinkronisasi aktif")}</span>
            <DevicePermissionsModal audience="owner" />
            <LanguageToggle />
            <ThemeToggle />
            <button type="button" className="secondary-button topbar-logout" onClick={() => void logout()}><LogOut size={15} /><span>{t("Keluar")}</span></button>
          </div>
        </header>
        <div className="content-area">
          {error && <div className="inline-notice" role="alert"><ShieldCheck size={16} /> {error}</div>}
          {section === "profile" ? (
            <AccountProfile authUser={user} profile={profile} audience="owner" />
          ) : section === "overview" ? (
            <OwnerOverview
              name={profile.name || "Owner"}
              onManageEmployees={() => setSection("employees")}
              onManageAttendance={() => setSection("attendance")}
              onManageTasks={() => setSection("tasks")}
              onManageOperations={() => setSection("operations")}
              onManagePos={() => setSection("pos")}
              onManageWebBridge={() => setSection("webBridge")}
            />
          ) : section === "employees" ? (
            <EmployeeManagement ownerUid={user.uid} />
          ) : section === "attendance" ? (
            <AttendanceSettingsPage ownerUid={user.uid} />
          ) : section === "operations" ? (
            <OperationsWorkspace actorUid={user.uid} actorName={profile.name || "Owner"} owner />
          ) : section === "pos" ? (
            <PosWorkspace
              actorUid={user.uid}
              actorName={profile.name || "Owner"}
              owner
              onOpenStock={() => setSection("operations")}
              onBack={() => setSection("overview")}
            />
          ) : section === "webBridge" ? (
            <WebTicketsBridge
              actorUid={user.uid}
              actorName={profile.name || "Owner"}
              owner
              onOpenServices={() => setSection("operations")}
              onOpenOrders={() => setSection("operations")}
              onBack={() => setSection("overview")}
            />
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
  onManagePos: () => void;
  onManageWebBridge: () => void;
}

function OwnerOverview({ name, onManageEmployees, onManageAttendance, onManageTasks, onManageOperations, onManagePos, onManageWebBridge }: OwnerOverviewProps) {
  const { language, t } = useLanguage();
  const hour = new Date().getHours();
  const greeting = language === "en"
    ? hour < 11 ? "Good morning" : hour < 15 ? "Good afternoon" : hour < 19 ? "Good evening" : "Good evening"
    : hour < 11 ? "Selamat pagi" : hour < 15 ? "Selamat siang" : hour < 19 ? "Selamat sore" : "Selamat malam";

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> OWNER CONSOLE</div>
          <h1>{greeting}, {name}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Semua operasional dimulai dari sini.")}</p>
        </div>
        <button className="primary-button" onClick={onManageEmployees}><Plus size={17} /> {t("Tambah karyawan")}</button>
      </section>

      <section className="welcome-panel glass-panel">
        <div className="welcome-copy">
          <div className="welcome-icon"><Activity size={20} /></div>
          <div className="eyebrow">{t("RUANG KENDALI USAHA")}</div>
          <h2>{t("Bisnis lebih teratur,")}<br /><span className="brand-accent">{t("mulai dari tim yang tepat.")}</span></h2>
          <p className="muted">{t("Atur akses dan tanggung jawab setiap karyawan langsung dari satu tempat.")}</p>
          <button className="text-button" onClick={onManageEmployees}>{t("Kelola tim")} <ArrowUpRight size={16} /></button>
        </div>
        <div className="welcome-visual" aria-hidden="true">
          <div className="orbit orbit-one" /><div className="orbit orbit-two" />
          <div className="visual-core"><CircleDollarSign size={39} /></div>
          <span className="visual-spark spark-one" /><span className="visual-spark spark-two" />
        </div>
      </section>

      <div className="section-title-row"><div><h2>{t("Mulai kelola")}</h2><p className="muted">{t("Akses cepat ke alat utama Anda.")}</p></div></div>
      <section className="quick-grid">
        <button className="quick-card glass-panel" onClick={onManageEmployees}>
          <span className="quick-icon"><Users size={19} /></span>
          <span><strong>{t("Manajemen karyawan")}</strong><small>{t("Atur akun, peran, dan hak akses")}</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageAttendance}>
          <span className="quick-icon"><CalendarCheck size={19} /></span>
          <span><strong>{t("Pengaturan presensi")}</strong><small>{t("Lokasi toko, radius, dan jenis presensi")}</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageTasks}>
          <span className="quick-icon"><ClipboardList size={19} /></span>
          <span><strong>{t("Manajemen tugas")}</strong><small>{t("Buat tugas dan tinjau bukti karyawan")}</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageOperations}>
          <span className="quick-icon"><CircleDollarSign size={19} /></span>
          <span><strong>{t("Modul operasional")}</strong><small>{t("Kas, stok, servis, dan pemesanan")}</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManagePos}>
          <span className="quick-icon"><ShoppingCart size={19} /></span>
          <span><strong>{t("POS")}</strong><small>{t("Kasir cepat terhubung ke Kelola Stok dan Faktur")}</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
        <button className="quick-card glass-panel" onClick={onManageWebBridge}>
          <span className="quick-icon"><Globe size={19} /></span>
          <span><strong>{t("Order Web")}</strong><small>{t("Tarik tiket servis dan pesanan dari wawancellcomp.my.id")}</small></span>
          <ArrowUpRight size={16} className="quick-arrow" />
        </button>
      </section>
    </motion.div>
  );
}
