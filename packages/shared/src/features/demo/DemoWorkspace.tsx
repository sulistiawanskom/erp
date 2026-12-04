import { useState } from "react";
import { ArrowLeft, BriefcaseBusiness, CalendarCheck, Check, ClipboardList, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageProvider";

type DemoSection = "overview" | "tasks" | "attendance" | "operations" | "profile";

interface DemoWorkspaceProps {
  audience: "owner" | "staff";
  onExit: () => void;
}

const demoTasks = [
  { title: "Organize the service counter", label: "Recurring · Daily", status: "In progress", tone: "demo-tone-blue" },
  { title: "Prepare the weekly stock count", label: "Meeting · One-time", status: "Due today", tone: "demo-tone-violet" },
  { title: "Check customer device pickups", label: "Ad-hoc Task", status: "Awaiting review", tone: "demo-tone-amber" }
];

export function DemoWorkspace({ audience, onExit }: DemoWorkspaceProps) {
  const { t } = useLanguage();
  const [section, setSection] = useState<DemoSection>("overview");
  const name = audience === "owner" ? t("Demo Owner") : t("Demo Staff");
  const navigation: { id: DemoSection; label: string; icon: typeof BriefcaseBusiness }[] = audience === "owner"
    ? [
      { id: "overview", label: t("Overview"), icon: BriefcaseBusiness },
      { id: "tasks", label: t("Task management"), icon: ClipboardList },
      { id: "operations", label: t("Operations"), icon: ShieldCheck },
      { id: "profile", label: t("My profile"), icon: UserRound }
    ]
    : [
      { id: "overview", label: t("Home"), icon: BriefcaseBusiness },
      { id: "tasks", label: t("My tasks"), icon: ClipboardList },
      { id: "attendance", label: t("Attendance"), icon: CalendarCheck },
      { id: "profile", label: t("My profile"), icon: UserRound }
    ];

  const sectionTitle = navigation.find((item) => item.id === section)?.label ?? t("Overview");
  const isTasks = section === "tasks";
  const isOperations = section === "operations";
  const isAttendance = section === "attendance";
  const isProfile = section === "profile";
  const demoMetrics: Array<[string, string]> = isOperations
    ? [["Cash balance", "Rp 8.450.000"], ["Low stock", "2 items"], ["Service queue", "4 devices"], ["Customer orders", "3 active"]]
    : audience === "owner"
      ? [["Team members", "4"], ["Tasks to review", "2"], ["Cash balance", "Rp 8.450.000"], ["Low stock", "2 items"]]
      : [["Tasks today", "3"], ["Awaiting review", "1"], ["Attendance", "Not recorded"], ["Store distance", "12 m"]];

  return (
    <div className="demo-shell">
      <aside className="demo-sidebar">
        <div className="brand-lockup"><span className="brand-mark"><BriefcaseBusiness size={19} /></span><span>WAWAN<span className="brand-accent">CELL</span></span></div>
        <div className="demo-badge"><span className="status-dot" />{t("DEMO MODE")}</div>
        <nav className="sidebar-nav" aria-label={t("Demo navigation")}>
          {navigation.map(({ id, label, icon: Icon }) => (
            <button type="button" className={`nav-link ${section === id ? "nav-link-active" : ""}`} key={id} onClick={() => setSection(id)}>
              <Icon size={18} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="demo-account">
          <div className="avatar">{name.slice(0, 1)}</div><span><strong>{name}</strong><small>{audience === "owner" ? t("Owner") : t("Staff")}</small></span>
        </div>
      </aside>
      <main className="demo-main">
        <header className="demo-topbar">
          <div className="breadcrumb"><span>{t("Demo workspace")}</span><span className="breadcrumb-separator">/</span><strong>{sectionTitle}</strong></div>
          <button type="button" className="secondary-button" onClick={onExit}><LogOut size={15} />{t("Exit demo")}</button>
        </header>
        <section className="demo-content">
          <div className="demo-notice"><ShieldCheck size={17} /><span>{t("Demo mode — sample data only. Changes are not saved to Firebase.")}</span></div>
          <div className="page-heading">
            <div><div className="eyebrow"><span className="status-dot" />{t(audience === "owner" ? "OWNER PORTAL" : "STAFF PORTAL")}</div>
              <h1>{isProfile ? t("My profile") : isTasks ? t(audience === "owner" ? "Task management" : "My tasks") : isOperations ? t("Operations overview") : isAttendance ? t("Attendance overview") : `${t("Hello")}, ${name}`}<span className="brand-accent">.</span></h1>
              <p className="muted">{t("Explore the interface with example information. Nothing here changes live business data.")}</p>
            </div>
          </div>
          {isTasks ? (
            <section className="demo-task-list">
              {demoTasks.map((task) => <article className="glass-panel demo-task-card" key={task.title}>
                <span className={`demo-task-icon ${task.tone}`}><ClipboardList size={18} /></span>
                <div><strong>{t(task.title)}</strong><small>{t(task.label)}</small></div>
                <span className="task-status">{t(task.status)}</span>
              </article>)}
            </section>
          ) : isProfile ? (
            <section className="glass-panel demo-profile-card">
              <div className="profile-avatar-fallback">{name.slice(0, 1)}</div>
              <div><h2>{name}</h2><p>{audience === "owner" ? "owner.demo@example.test" : "staff.demo@example.test"}</p><span className="role-pill">{audience === "owner" ? t("Owner") : t("Service staff")}</span></div>
            </section>
          ) : isAttendance ? (
            <section className="glass-panel demo-attendance-card"><CalendarCheck size={23} /><h2>{t("Attendance overview")}</h2><p>{t("Store area detected · 12 m away")}</p><button className="primary-button" type="button" disabled><Check size={16} />{t("Sample attendance recorded")}</button></section>
          ) : isOperations ? (
            <section className="demo-metric-grid">
              {demoMetrics.map(([label, value]) => <article className="glass-panel demo-metric" key={label}><span>{t(label)}</span><strong>{t(value)}</strong></article>)}
            </section>
          ) : (
            <>
              <section className="demo-metric-grid">
                {demoMetrics.map(([label, value]) => <article className="glass-panel demo-metric" key={label}><span>{t(label)}</span><strong>{t(value)}</strong></article>)}
              </section>
              <section className="glass-panel demo-preview">
                <div className="section-title-row"><div><h2>{t("Recent tasks")}</h2><p className="muted">{t("Example tasks for this demo.")}</p></div><button type="button" className="text-button" onClick={() => setSection("tasks")}>{t("View tasks")} <ArrowLeft size={15} /></button></div>
                {demoTasks.slice(0, 2).map((task) => <div className="demo-preview-row" key={task.title}><ClipboardList size={16} /><span>{t(task.title)}</span><small>{t(task.status)}</small></div>)}
              </section>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
