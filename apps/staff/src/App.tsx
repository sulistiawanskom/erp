import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  CalendarCheck,
  Boxes,
  BookOpen,
  ClipboardPlus,
  CircleDollarSign,
  LayoutDashboard,
  LogOut,
  PackageOpen,
  ClipboardList,
  ShoppingBag,
  Smartphone,
  Wrench
} from "lucide-react";
import {
  LoginPage,
  GuidePage,
  OperationsWorkspace,
  PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  ThemeToggle,
  useAuth,
  type StaffPermission
} from "@wawancellcomp/shared";
import { AttendancePage } from "./features/attendance/AttendancePage";
import { useAttendance } from "./features/attendance/useAttendance";
import { StaffTasks } from "./features/tasks/StaffTasks";

type StaffView = StaffPermission | "attendance" | "tasks" | "guide" | null;

const permissionIcons = {
  viewCash: CircleDollarSign,
  inputCash: ClipboardPlus,
  manageStock: Boxes,
  manageServices: Wrench,
  manageOrders: ShoppingBag,
  managePurchases: PackageOpen
} satisfies Record<StaffPermission, typeof CircleDollarSign>;

export default function App() {
  const { user, profile, loading, logout, error } = useAuth();

  if (loading) {
    return <div className="full-screen-loader"><span className="loader-ring" />Memuat sesi...</div>;
  }
  if (!user) {
    return <LoginPage audience="staff" subtitle="Masuk untuk mengakses tugas operasional Anda." />;
  }
  if (!profile || profile.accountType !== "staff") {
    return (
      <main className="access-denied">
        <div className="glass-panel access-card">
          <Smartphone size={30} />
          <h1>Akun belum diaktifkan</h1>
          <p className="muted">{error || "Profil karyawan tidak ditemukan. Minta owner mengatur akses akun Anda."}</p>
          <button className="secondary-button" onClick={() => void logout()}><LogOut size={16} /> Keluar</button>
        </div>
      </main>
    );
  }

  return <StaffWorkspace staffUid={user.uid} staffName={profile.name || "Karyawan"} role={profile.role} permissions={profile.permissions} onLogout={() => void logout()} />;
}

interface StaffWorkspaceProps {
  staffUid: string;
  staffName: string;
  role: string;
  permissions: Record<StaffPermission, boolean>;
  onLogout: () => void;
}

function StaffWorkspace({ staffUid, staffName, role, permissions, onLogout }: StaffWorkspaceProps) {
  const [activeView, setActiveView] = useState<StaffView>(null);
  const attendance = useAttendance({ staffUid, staffName });
  const automaticAttendanceOpened = useRef(false);
  const availablePermissions = STAFF_PERMISSIONS.filter((permission) => permissions[permission] === true);
  const visiblePermissions = availablePermissions.filter((permission) => !(permission === "inputCash" && permissions.viewCash));

  useEffect(() => {
    if (
      activeView !== null
      && activeView !== "attendance"
      && activeView !== "tasks"
      && activeView !== "guide"
      && !availablePermissions.includes(activeView)
    ) {
      setActiveView(null);
    }
  }, [activeView, availablePermissions.join("|")]);

  useEffect(() => {
    if (
      !automaticAttendanceOpened.current
      && attendance.settingsReady
      && attendance.recordsReady
      && attendance.withinRadius
      && attendance.pendingTypes.length > 0
    ) {
      automaticAttendanceOpened.current = true;
      setActiveView("attendance");
    }
  }, [
    attendance.settingsReady,
    attendance.recordsReady,
    attendance.withinRadius,
    attendance.pendingTypes.join("|")
  ]);

  const activeTitle = activeView === "attendance"
    ? "Presensi"
    : activeView === "tasks"
      ? "Tugas saya"
      : activeView === "guide"
        ? "Panduan & istilah"
      : activeView
        ? PERMISSION_LABELS[activeView]
        : "Beranda";

  return (
    <div className="app-shell">
      <aside className="sidebar staff-sidebar">
        <a className="brand-lockup sidebar-brand" href="#">
          <span className="brand-mark"><Smartphone size={19} /></span>
          <span>WAWAN<span className="brand-accent">CELL</span></span>
        </a>
        <div className="sidebar-caption">MENU OPERASIONAL</div>
        <nav className="sidebar-nav" aria-label="Navigasi karyawan">
          <button
            className={`nav-link ${activeView === null ? "nav-link-active" : ""}`}
            onClick={() => setActiveView(null)}
          >
            <LayoutDashboard size={18} /><span>Beranda</span>
          </button>
          <button
            className={`nav-link ${activeView === "attendance" ? "nav-link-active" : ""}`}
            onClick={() => setActiveView("attendance")}
          >
            <CalendarCheck size={18} /><span>Presensi</span>
          </button>
          <button
            className={`nav-link ${activeView === "tasks" ? "nav-link-active" : ""}`}
            onClick={() => setActiveView("tasks")}
          >
            <ClipboardList size={18} /><span>Tugas saya</span>
          </button>
          <button
            className={`nav-link ${activeView === "guide" ? "nav-link-active" : ""}`}
            onClick={() => setActiveView("guide")}
          >
            <BookOpen size={18} /><span>Panduan</span>
          </button>
          {visiblePermissions.map((permission) => {
            const Icon = permissionIcons[permission];
            return (
              <button
                key={permission}
                className={`nav-link ${activeView === permission ? "nav-link-active" : ""}`}
                onClick={() => setActiveView(permission)}
              >
                <Icon size={18} /><span>{PERMISSION_LABELS[permission]}</span>
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="account-chip">
            <div className="avatar">{staffName.slice(0, 1).toUpperCase()}</div>
            <div className="account-copy"><strong>{staffName}</strong><span>{role || "Staff"}</span></div>
            <button className="account-logout" aria-label="Keluar" onClick={onLogout}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{activeTitle}</strong></div>
          <div className="topbar-actions"><span className="live-indicator"><i /> Akses tersinkron</span><ThemeToggle /></div>
        </header>
        <div className="content-area">
          {activeView === "attendance" ? (
            <AttendancePage attendance={attendance} />
          ) : activeView === "tasks" ? (
            <StaffTasks staffUid={staffUid} staffName={staffName} />
          ) : activeView === "guide" ? (
            <GuidePage audience="staff" />
          ) : activeView ? (
            <StaffModule permission={activeView} name={staffName} staffUid={staffUid} permissions={permissions} />
          ) : (
            <StaffHome name={staffName} role={role} permissions={visiblePermissions} onSelect={setActiveView} />
          )}
        </div>
      </main>
    </div>
  );
}

interface StaffHomeProps {
  name: string;
  role: string;
  permissions: StaffPermission[];
  onSelect: (view: StaffView) => void;
}

function StaffHome({ name, role, permissions, onSelect }: StaffHomeProps) {
  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> STAFF WORKSPACE</div>
          <h1>Halo, {name}<span className="brand-accent">.</span></h1>
          <p className="muted">Selamat bekerja. Berikut akses operasional yang tersedia untuk Anda.</p>
        </div>
        <span className="role-pill"><span />{role || "Staff"}</span>
      </section>
      <section className="staff-welcome glass-panel">
        <div className="welcome-icon"><Smartphone size={20} /></div>
        <div><div className="eyebrow">RUANG KERJA ANDA</div><h2>Fokus pada pekerjaan,<br /><span className="brand-accent">semua akses sudah siap.</span></h2>
          <p className="muted">{permissions.length ? `Presensi dan tugas selalu tersedia, ditambah ${permissions.length} modul sesuai izin owner.` : "Presensi dan tugas tersedia. Minta owner untuk memberikan akses modul operasional lainnya."}</p>
        </div>
      </section>
      <div className="section-title-row"><div><h2>Menu yang tersedia</h2><p className="muted">Daftar ini mengikuti hak akses dari owner secara langsung.</p></div></div>
      <section className="quick-grid staff-module-grid">
          <button className="quick-card glass-panel" onClick={() => onSelect("attendance")}>
            <span className="quick-icon"><CalendarCheck size={19} /></span>
            <span><strong>Presensi</strong><small>Catat kehadiran di area toko</small></span>
            <span className="access-enabled"><i /> Aktif</span>
          </button>
          <button className="quick-card glass-panel" onClick={() => onSelect("tasks")}>
            <span className="quick-icon"><ClipboardList size={19} /></span>
            <span><strong>Tugas saya</strong><small>Lihat dan kirim bukti pekerjaan</small></span>
            <span className="access-enabled"><i /> Aktif</span>
          </button>
          {permissions.map((permission) => {
            const Icon = permissionIcons[permission];
            return (
              <button className="quick-card glass-panel" key={permission} onClick={() => onSelect(permission)}>
                <span className="quick-icon"><Icon size={19} /></span>
                <span><strong>{PERMISSION_LABELS[permission]}</strong><small>Buka modul operasional</small></span>
                <span className="access-enabled"><i /> Aktif</span>
              </button>
            );
          })}
      </section>
    </motion.div>
  );
}

interface StaffModuleProps {
  permission: StaffPermission;
  name: string;
  staffUid: string;
  permissions: Record<StaffPermission, boolean>;
}

function StaffModule({ permission, name, staffUid, permissions }: StaffModuleProps) {
  const moduleByPermission = {
    viewCash: "cash",
    inputCash: "cash",
    manageStock: "inventory",
    manageServices: "services",
    manageOrders: "customerOrders",
    managePurchases: "purchaseOrders"
  } as const;
  return <OperationsWorkspace actorUid={staffUid} actorName={name} permissions={permissions} selectedModule={moduleByPermission[permission]} />;
}
