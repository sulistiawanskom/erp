import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { User } from "firebase/auth";
import {
  CalendarCheck,
  Boxes,
  BookOpen,
  ClipboardPlus,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Globe,
  LayoutDashboard,
  LogOut,
  PackageOpen,
  ClipboardList,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  ReceiptText,
  UserRound,
  Wrench
} from "lucide-react";
import {
  LoginPage,
  DevicePermissionsModal,
  GuidePage,
  AccountProfile,
  DemoWorkspace,
  OperationsWorkspace,
  PosWorkspace,
  PERMISSION_LABELS,
  STAFF_PERMISSIONS,
  ThemeToggle,
  LanguageToggle,
  WebTicketsBridge,
  useAuth,
  useLanguage,
  type StaffPermission,
  type UserProfile
} from "@wawancellcomp/shared";
import { AttendancePage } from "./features/attendance/AttendancePage";
import { useAttendance } from "./features/attendance/useAttendance";
import { InvoiceWorkspace } from "./features/invoices/InvoiceWorkspace";
import { StaffTasks } from "./features/tasks/StaffTasks";

type StaffView = StaffPermission | "attendance" | "tasks" | "guide" | "profile" | "invoices" | "pos" | "webBridge" | null;

const permissionIcons = {
  viewCash: CircleDollarSign,
  inputCash: ClipboardPlus,
  manageStock: Boxes,
  manageServices: Wrench,
  manageOrders: ShoppingBag,
  managePurchases: PackageOpen
} satisfies Record<StaffPermission, typeof CircleDollarSign>;

export default function App() {
  const { user, profile, loading, logout, error, demoAudience } = useAuth();
  const { t } = useLanguage();

  if (demoAudience === "staff") {
    return <DemoWorkspace audience="staff" onExit={() => void logout()} />;
  }
  if (loading) {
    return <div className="full-screen-loader"><span className="loader-ring" />{t("Memuat sesi...")}</div>;
  }
  if (!user) {
    return <LoginPage audience="staff" subtitle="Masuk untuk mengakses tugas operasional Anda." />;
  }
  if (!profile || profile.accountType !== "staff") {
    return (
      <main className="access-denied">
        <div className="glass-panel access-card">
          <Smartphone size={30} />
          <h1>{t("Akun belum diaktifkan")}</h1>
          <p className="muted">{error || t("Profil karyawan tidak ditemukan. Minta owner mengatur akses akun Anda.")}</p>
          <button className="secondary-button" onClick={() => void logout()}><LogOut size={16} /> {t("Keluar")}</button>
        </div>
      </main>
    );
  }

  return <StaffWorkspace authUser={user} profile={profile} onLogout={() => void logout()} />;
}

interface StaffWorkspaceProps {
  authUser: User;
  profile: UserProfile;
  onLogout: () => void;
}

function StaffWorkspace({ authUser, profile, onLogout }: StaffWorkspaceProps) {
  const { t } = useLanguage();
  const staffUid = authUser.uid;
  const staffName = profile.name || "Karyawan";
  const role = profile.role;
  const permissions = profile.permissions;
  const [activeView, setActiveView] = useState<StaffView>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("wawancellcomp-staff-sidebar-collapsed") === "true");
  const attendance = useAttendance({ staffUid, staffName });
  const automaticAttendanceOpened = useRef(false);
  const availablePermissions = STAFF_PERMISSIONS.filter((permission) => permissions[permission] === true);
  const visiblePermissions = availablePermissions.filter((permission) => !(permission === "inputCash" && permissions.viewCash));
  const canAccessPos = permissions.manageStock || permissions.manageOrders || permissions.managePurchases;
  const canAccessWebBridge = permissions.manageServices || permissions.manageOrders;

  useEffect(() => {
    localStorage.setItem("wawancellcomp-staff-sidebar-collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (
      activeView !== null
      && activeView !== "attendance"
      && activeView !== "tasks"
      && activeView !== "guide"
      && activeView !== "profile"
      && activeView !== "invoices"
      && activeView !== "pos"
      && activeView !== "webBridge"
      && !availablePermissions.includes(activeView)
    ) {
      setActiveView(null);
    }
    if (activeView === "invoices" && !permissions.manageOrders) {
      setActiveView(null);
    }
    if (activeView === "pos" && !canAccessPos) {
      setActiveView(null);
    }
    if (activeView === "webBridge" && !canAccessWebBridge) {
      setActiveView(null);
    }
  }, [activeView, availablePermissions.join("|"), permissions.manageOrders, canAccessPos, canAccessWebBridge]);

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
    ? t("Presensi")
    : activeView === "tasks"
      ? t("Tugas saya")
      : activeView === "guide"
        ? t("Panduan & istilah")
        : activeView === "profile"
          ? t("Profil saya")
            : activeView === "invoices"
              ? t("Faktur")
              : activeView === "pos"
                ? t("POS")
                : activeView === "webBridge"
                  ? t("Order Web")
                  : activeView
                    ? t(PERMISSION_LABELS[activeView])
                    : t("Beranda");

  return (
    <div className={`app-shell ${sidebarCollapsed ? "app-shell-collapsed" : ""}`}>
      <motion.aside
        className={`sidebar staff-sidebar ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}
        animate={{ width: sidebarCollapsed ? 76 : 250 }}
        transition={{ duration: 0.22, ease: "easeInOut" }}
      >
        <div className="sidebar-header">
          <a className="brand-lockup sidebar-brand" href="#">
            <span className="brand-mark"><Smartphone size={19} /></span>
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
        <div className="sidebar-caption">{t("MENU OPERASIONAL")}</div>
        <nav className="sidebar-nav" aria-label="Navigasi karyawan">
          <button
            className={`nav-link ${activeView === null ? "nav-link-active" : ""}`}
            title={sidebarCollapsed ? t("Beranda") : undefined}
            onClick={() => setActiveView(null)}
          >
            <LayoutDashboard size={18} /><span>{t("Beranda")}</span>
          </button>
          <button
            className={`nav-link ${activeView === "attendance" ? "nav-link-active" : ""}`}
            title={sidebarCollapsed ? t("Presensi") : undefined}
            onClick={() => setActiveView("attendance")}
          >
            <CalendarCheck size={18} /><span>{t("Presensi")}</span>
          </button>
          <button
            className={`nav-link ${activeView === "tasks" ? "nav-link-active" : ""}`}
            title={sidebarCollapsed ? t("Tugas saya") : undefined}
            onClick={() => setActiveView("tasks")}
          >
            <ClipboardList size={18} /><span>{t("Tugas saya")}</span>
          </button>
          {canAccessPos && (
            <button
              className={`nav-link ${activeView === "pos" ? "nav-link-active" : ""}`}
              title={sidebarCollapsed ? t("POS") : undefined}
              onClick={() => setActiveView("pos")}
            >
              <ShoppingCart size={18} /><span>{t("POS")}</span>
            </button>
          )}
          {canAccessWebBridge && (
            <button
              className={`nav-link ${activeView === "webBridge" ? "nav-link-active" : ""}`}
              title={sidebarCollapsed ? t("Order Web") : undefined}
              onClick={() => setActiveView("webBridge")}
            >
              <Globe size={18} /><span>{t("Order Web")}</span>
            </button>
          )}
          {permissions.manageOrders && (
            <button
              className={`nav-link ${activeView === "invoices" ? "nav-link-active" : ""}`}
              title={sidebarCollapsed ? t("Faktur") : undefined}
              onClick={() => setActiveView("invoices")}
            >
              <ReceiptText size={18} /><span>{t("Faktur")}</span>
            </button>
          )}
          <button
            className={`nav-link ${activeView === "guide" ? "nav-link-active" : ""}`}
            title={sidebarCollapsed ? t("Panduan") : undefined}
            onClick={() => setActiveView("guide")}
          >
            <BookOpen size={18} /><span>{t("Panduan")}</span>
          </button>
          <button
            className={`nav-link ${activeView === "profile" ? "nav-link-active" : ""}`}
            title={sidebarCollapsed ? t("Profil saya") : undefined}
            onClick={() => setActiveView("profile")}
          >
            <UserRound size={18} /><span>{t("Profil saya")}</span>
          </button>
          {visiblePermissions.map((permission) => {
            const Icon = permissionIcons[permission];
            return (
              <button
                key={permission}
                className={`nav-link ${activeView === permission ? "nav-link-active" : ""}`}
                title={sidebarCollapsed ? t(PERMISSION_LABELS[permission]) : undefined}
                onClick={() => setActiveView(permission)}
              >
                <Icon size={18} /><span>{t(PERMISSION_LABELS[permission])}</span>
              </button>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="account-chip">
            <div className="avatar">{staffName.slice(0, 1).toUpperCase()}</div>
            <div className="account-copy"><strong>{staffName}</strong><span>{role || "Staff"}</span></div>
          </div>
          <button type="button" className="secondary-button sidebar-logout" onClick={onLogout}><LogOut size={15} /><span>{t("Keluar")}</span></button>
        </div>
      </motion.aside>

      <main className={`main-panel ${sidebarCollapsed ? "main-panel-collapsed" : ""}`}>
        <header className="topbar">
          <div className="breadcrumb"><span>{t("Workspace")}</span><span className="breadcrumb-separator">/</span><strong>{activeTitle}</strong></div>
          <div className="topbar-actions">
            <span className="live-indicator"><i /> {t("Akses tersinkron")}</span>
            <DevicePermissionsModal audience="staff" />
            <LanguageToggle />
            <ThemeToggle />
            <button type="button" className="secondary-button topbar-logout" onClick={onLogout}><LogOut size={15} /><span>{t("Keluar")}</span></button>
          </div>
        </header>
        <div className="content-area">
          {activeView === "attendance" ? (
            <AttendancePage attendance={attendance} />
          ) : activeView === "profile" ? (
            <AccountProfile authUser={authUser} profile={profile} audience="staff" />
          ) : activeView === "tasks" ? (
            <StaffTasks staffUid={staffUid} staffName={staffName} />
          ) : activeView === "invoices" ? (
            permissions.manageOrders
              ? <InvoiceWorkspace actorUid={staffUid} onReturn={() => setActiveView(null)} />
              : null
          ) : activeView === "pos" ? (
            canAccessPos ? (
              <PosWorkspace
                actorUid={staffUid}
                actorName={staffName}
                permissions={permissions}
                onBack={() => setActiveView(null)}
                onOpenStock={permissions.manageStock ? () => setActiveView("manageStock") : undefined}
                onOpenInvoices={permissions.manageOrders ? () => setActiveView("invoices") : undefined}
              />
            ) : null
          ) : activeView === "webBridge" ? (
            canAccessWebBridge ? (
              <WebTicketsBridge
                actorUid={staffUid}
                actorName={staffName}
                permissions={permissions}
                onBack={() => setActiveView(null)}
                onOpenServices={permissions.manageServices ? () => setActiveView("manageServices") : undefined}
                onOpenOrders={permissions.manageOrders ? () => setActiveView("manageOrders") : undefined}
              />
            ) : null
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
  const { t } = useLanguage();
  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> {t("STAFF WORKSPACE")}</div>
          <h1>{t("Halo")}, {name}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Selamat bekerja. Berikut akses operasional yang tersedia untuk Anda.")}</p>
        </div>
        <span className="role-pill"><span />{role || t("Staff")}</span>
      </section>
      <section className="staff-welcome glass-panel">
        <div className="welcome-icon"><Smartphone size={20} /></div>
        <div><div className="eyebrow">{t("RUANG KERJA ANDA")}</div><h2>{t("Fokus pada pekerjaan,")}<br /><span className="brand-accent">{t("semua akses sudah siap.")}</span></h2>
          <p className="muted">{permissions.length
            ? `${t("Presensi dan tugas selalu tersedia")}, ${permissions.length} ${t("modul sesuai izin owner.")}`
            : t("Presensi dan tugas tersedia. Minta owner untuk memberikan akses modul operasional lainnya.")}</p>
        </div>
      </section>
      <div className="section-title-row"><div><h2>{t("Menu yang tersedia")}</h2><p className="muted">{t("Daftar ini mengikuti hak akses dari owner secara langsung.")}</p></div></div>
      <section className="quick-grid staff-module-grid">
          <button className="quick-card glass-panel" onClick={() => onSelect("attendance")}>
            <span className="quick-icon"><CalendarCheck size={19} /></span>
            <span><strong>{t("Presensi")}</strong><small>{t("Catat kehadiran di area toko")}</small></span>
            <span className="access-enabled"><i /> {t("Aktif")}</span>
          </button>
          <button className="quick-card glass-panel" onClick={() => onSelect("tasks")}>
            <span className="quick-icon"><ClipboardList size={19} /></span>
            <span><strong>{t("Tugas saya")}</strong><small>{t("Lihat dan kirim bukti pekerjaan")}</small></span>
            <span className="access-enabled"><i /> {t("Aktif")}</span>
          </button>
          {(permissions.includes("manageStock") || permissions.includes("manageOrders") || permissions.includes("managePurchases")) && (
            <button className="quick-card glass-panel" onClick={() => onSelect("pos")}>
              <span className="quick-icon"><ShoppingCart size={19} /></span>
              <span><strong>{t("POS")}</strong><small>{t("Kasir cepat terhubung ke Kelola Stok dan Faktur")}</small></span>
              <span className="access-enabled"><i /> {t("Aktif")}</span>
            </button>
          )}
          {(permissions.includes("manageServices") || permissions.includes("manageOrders")) && (
            <button className="quick-card glass-panel" onClick={() => onSelect("webBridge")}>
              <span className="quick-icon"><Globe size={19} /></span>
              <span><strong>{t("Order Web")}</strong><small>{t("Tarik tiket servis dan pesanan dari wawancellcomp.my.id")}</small></span>
              <span className="access-enabled"><i /> {t("Aktif")}</span>
            </button>
          )}
          {permissions.includes("manageOrders") && (
            <button className="quick-card glass-panel" onClick={() => onSelect("invoices")}>
              <span className="quick-icon"><ReceiptText size={19} /></span>
              <span><strong>{t("Faktur")}</strong><small>{t("Buat, cetak, dan lihat riwayat faktur")}</small></span>
              <span className="access-enabled"><i /> {t("Aktif")}</span>
            </button>
          )}
          <button className="quick-card glass-panel" onClick={() => onSelect("profile")}>
            <span className="quick-icon"><UserRound size={19} /></span>
            <span><strong>{t("Profil saya")}</strong><small>{t("Kelola informasi dan keamanan akun")}</small></span>
            <span className="access-enabled"><i /> {t("Akun")}</span>
          </button>
          {permissions.map((permission) => {
            const Icon = permissionIcons[permission];
            return (
              <button className="quick-card glass-panel" key={permission} onClick={() => onSelect(permission)}>
                <span className="quick-icon"><Icon size={19} /></span>
                <span><strong>{t(PERMISSION_LABELS[permission])}</strong><small>{t("Buka modul operasional")}</small></span>
                <span className="access-enabled"><i /> {t("Aktif")}</span>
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
