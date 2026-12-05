import { useEffect, useState } from "react";
import { collection, onSnapshot, query, orderBy, limit } from "firebase/firestore";
import { AlertCircle, History } from "lucide-react";
import { db } from "../../firebase";
import { useLanguage } from "../../i18n/LanguageProvider";
import type { AuditAction, AuditEntity, AuditEvent } from "./audit";

const actionLabels: Record<AuditAction, string> = {
  created: "Dibuat",
  updated: "Diperbarui",
  deleted: "Dihapus",
  payment_recorded: "Pembayaran dicatat",
  status_changed: "Status diubah",
  stock_adjusted: "Stok disesuaikan",
  received: "Barang diterima",
  submitted: "Bukti dikirim",
  reviewed: "Review tugas",
  permissions_updated: "Hak akses diubah",
  backup_exported: "Cadangan diekspor",
  backup_restored: "Cadangan dipulihkan"
};

const entityLabels: Record<AuditEntity, string> = {
  cashEntry: "Transaksi kas",
  inventory: "Stok barang",
  service: "Servis",
  customerOrder: "Order pelanggan",
  purchaseOrder: "Order supplier",
  invoice: "Faktur",
  user: "Akun karyawan",
  task: "Tugas",
  taskSubmission: "Bukti tugas",
  attendance: "Presensi",
  backup: "Cadangan data"
};

function readEvent(id: string, value: Record<string, unknown>): AuditEvent | null {
  const validAction = typeof value.action === "string"
    && Object.prototype.hasOwnProperty.call(actionLabels, value.action);
  const validEntity = typeof value.entity === "string"
    && Object.prototype.hasOwnProperty.call(entityLabels, value.entity);
  if (
    typeof value.actorUid !== "string"
    || !validAction
    || !validEntity
    || typeof value.entityId !== "string"
  ) return null;
  return {
    id,
    actorUid: value.actorUid,
    action: value.action as AuditAction,
    entity: value.entity as AuditEntity,
    entityId: value.entityId,
    occurredAt: value.occurredAt
  };
}

function eventDate(value: unknown): string {
  if (
    typeof value === "object"
    && value !== null
    && "toDate" in value
    && typeof value.toDate === "function"
  ) {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(value.toDate());
  }
  return "Waktu tidak tersedia";
}

export function OperationsAuditLog() {
  const { t } = useLanguage();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!db) {
      setError("Firebase belum dikonfigurasi.");
      setLoading(false);
      return;
    }
    const recentEventsQuery = query(
      collection(db, "auditEvents"),
      orderBy("occurredAt", "desc"),
      limit(100)
    );
    return onSnapshot(recentEventsQuery, (snapshot) => {
      setEvents(snapshot.docs
        .map((event) => readEvent(event.id, event.data()))
        .filter((event): event is AuditEvent => event !== null));
      setError("");
      setLoading(false);
    }, (snapshotError) => {
      setError(snapshotError.message);
      setLoading(false);
    });
  }, []);

  return (
    <>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> {t("AUDIT OPERASIONAL")}</div>
          <h1>{t("Riwayat aktivitas")}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Riwayat metadata perubahan operasional, tanpa menyalin data pribadi.")}</p>
        </div>
        <span className="count-pill"><History size={14} /> {events.length} {t("aktivitas terakhir")}</span>
      </section>
      {error && <div className="feedback-banner feedback-error" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}
      {loading ? (
        <div className="inline-notice">{t("Memuat riwayat aktivitas...")}</div>
      ) : events.length === 0 ? (
        <div className="empty-state glass-panel">
          <div className="empty-icon"><History size={22} /></div>
          <h3>{t("Belum ada aktivitas tercatat")}</h3>
          <p className="muted">{t("Perubahan baru akan muncul di sini.")}</p>
        </div>
      ) : (
        <div className="operation-list">
          {events.map((event) => (
            <article className="operation-row glass-panel" key={event.id}>
              <div className="operation-row-icon"><History size={18} /></div>
              <div className="operation-row-copy">
                <strong>{t(actionLabels[event.action])} · {t(entityLabels[event.entity])}</strong>
                <span>{eventDate(event.occurredAt)} · {t("Akun")}: {event.actorUid}</span>
              </div>
              <span className="count-pill" title={event.entityId}>{event.entityId.slice(0, 18)}</span>
            </article>
          ))}
        </div>
      )}
      <p className="form-security-note">{t("Log ini bersifat append-only di Rules, tetapi bukan audit forensik: aplikasi browser tidak memiliki backend tepercaya.")}</p>
    </>
  );
}
