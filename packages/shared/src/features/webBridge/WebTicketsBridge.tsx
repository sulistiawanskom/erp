import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ExternalLink,
  Globe,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  Wrench,
  X
} from "lucide-react";
import { errorMessage } from "../../auth/AuthProvider";
import { db, rtdbConfigured } from "../../firebase";
import { useLanguage } from "../../i18n/LanguageProvider";
import { EMPTY_PERMISSIONS, type StaffPermissions } from "../../types";
import { RupiahInput } from "../../ui/RupiahInput";
import {
  acceptWebTicketToCustomerOrder,
  acceptWebTicketToService,
  DEFAULT_WEB_TICKET_LIMIT,
  fetchWebTickets,
  formatRupiahId,
  isServiceWebTicket,
  parseRupiahAmount,
  updateWebTicketTracking,
  WEB_TICKET_STATUS_OPTIONS,
  type WebTicket
} from "./rtdbBridge";
import "./web-tickets-bridge.css";

export interface WebTicketsBridgeProps {
  actorUid: string;
  actorName: string;
  owner?: boolean;
  permissions?: StaffPermissions;
  onOpenServices?: () => void;
  onOpenOrders?: () => void;
  onBack?: () => void;
}

type TicketFilter = "pending" | "all" | "synced" | "service" | "order";
type Feedback = { type: "error" | "success"; text: string };

function formatDateTimeId(isoString: string): string {
  if (!isoString) return "-";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function buildWhatsAppHref(phone: string, ticketCode: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) return null;
  const international = digits.startsWith("62")
    ? digits
    : digits.startsWith("0")
      ? `62${digits.slice(1)}`
      : `62${digits}`;
  const text = encodeURIComponent(`Halo, terkait tiket ${ticketCode} di WAWANCELLCOMP:`);
  return `https://wa.me/${international}?text=${text}`;
}

function ticketStatusClass(status: string): string {
  const lowered = status.toLowerCase();
  if (lowered.includes("selesai") || lowered.includes("siap")) return "status-completed";
  if (lowered.includes("batal")) return "status-revision";
  if (lowered.includes("proses") || lowered.includes("cek")) return "status-review";
  return "status-assigned";
}

export function WebTicketsBridge({
  actorUid,
  actorName,
  owner = false,
  permissions,
  onOpenServices,
  onOpenOrders,
  onBack
}: WebTicketsBridgeProps) {
  const { t } = useLanguage();
  const effectivePermissions = permissions ?? EMPTY_PERMISSIONS;
  const canManageServices = owner || effectivePermissions.manageServices;
  const canManageOrders = owner || effectivePermissions.manageOrders;
  const canAccessBridge = canManageServices || canManageOrders;

  const [tickets, setTickets] = useState<WebTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState<string>("");
  const [filter, setFilter] = useState<TicketFilter>("pending");
  const [searchTerm, setSearchTerm] = useState("");
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({});
  const [busyTicketCode, setBusyTicketCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const loadTickets = useCallback(async (showToastOnSuccess = false) => {
    if (!rtdbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const loaded = await fetchWebTickets(DEFAULT_WEB_TICKET_LIMIT);
      setTickets(loaded);
      setLastFetchedAt(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setCostDrafts((current) => {
        const next = { ...current };
        for (const ticket of loaded) {
          if (next[ticket.ticketCode] === undefined) {
            const initialAmount = ticket.total > 0 ? ticket.total : parseRupiahAmount(ticket.estimatedCost);
            next[ticket.ticketCode] = initialAmount > 0 ? String(initialAmount) : "";
          }
        }
        return next;
      });
      setNoteDrafts((current) => {
        const next = { ...current };
        for (const ticket of loaded) {
          if (next[ticket.ticketCode] === undefined) {
            next[ticket.ticketCode] = ticket.adminNote;
          }
        }
        return next;
      });
      setStatusDrafts((current) => {
        const next = { ...current };
        for (const ticket of loaded) {
          next[ticket.ticketCode] = ticket.status;
        }
        return next;
      });
      if (showToastOnSuccess) {
        setFeedback({ type: "success", text: `Berhasil memuat ${loaded.length} tiket terbaru dari wawancellcomp.my.id.` });
      }
    } catch (error) {
      setFeedback({ type: "error", text: `Gagal membaca antrean RTDB: ${errorMessage(error)}` });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canAccessBridge && rtdbConfigured) {
      void loadTickets(false);
    } else {
      setLoading(false);
    }
  }, [canAccessBridge, loadTickets]);

  const counts = useMemo(() => {
    let pending = 0;
    let synced = 0;
    let service = 0;
    let order = 0;
    for (const ticket of tickets) {
      if (ticket.erpSyncedAt) synced += 1;
      else pending += 1;
      if (isServiceWebTicket(ticket)) service += 1;
      else order += 1;
    }
    return { all: tickets.length, pending, synced, service, order };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    const queryText = searchTerm.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (filter === "pending" && ticket.erpSyncedAt) return false;
      if (filter === "synced" && !ticket.erpSyncedAt) return false;
      if (filter === "service" && !isServiceWebTicket(ticket)) return false;
      if (filter === "order" && isServiceWebTicket(ticket)) return false;
      if (!queryText) return true;
      return (
        ticket.ticketCode.toLowerCase().includes(queryText)
        || ticket.name.toLowerCase().includes(queryText)
        || ticket.phone.toLowerCase().includes(queryText)
        || ticket.subject.toLowerCase().includes(queryText)
        || ticket.category.toLowerCase().includes(queryText)
        || ticket.notes.toLowerCase().includes(queryText)
      );
    });
  }, [tickets, filter, searchTerm]);

  async function handleAcceptService(ticket: WebTicket) {
    setBusyTicketCode(ticket.ticketCode);
    setFeedback(null);
    try {
      const amount = parseRupiahAmount(costDrafts[ticket.ticketCode]);
      const adminNote = noteDrafts[ticket.ticketCode] ?? ticket.adminNote;
      const result = await acceptWebTicketToService(ticket, {
        actorUid,
        actorName,
        totalCost: amount,
        adminNote
      });
      await loadTickets(false);
      setFeedback({
        type: "success",
        text: result.alreadyExisted
          ? `Tiket ${ticket.ticketCode} sudah ada di Catatan Servis ERP (${result.docId}); status web disinkronkan.`
          : `Tiket ${ticket.ticketCode} berhasil diterima ke Catatan Servis ERP dan status lacak web diperbarui.`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `Gagal menerima tiket ke Servis: ${errorMessage(error)}` });
    } finally {
      setBusyTicketCode(null);
    }
  }

  async function handleAcceptOrder(ticket: WebTicket) {
    setBusyTicketCode(ticket.ticketCode);
    setFeedback(null);
    try {
      const amount = parseRupiahAmount(costDrafts[ticket.ticketCode]);
      if (amount <= 0) {
        throw new Error("Masukkan estimasi harga (lebih dari Rp 0) terlebih dahulu untuk membuat Order Pesanan.");
      }
      const adminNote = noteDrafts[ticket.ticketCode] ?? ticket.adminNote;
      const result = await acceptWebTicketToCustomerOrder(ticket, {
        actorUid,
        actorName,
        unitPrice: amount,
        adminNote
      });
      await loadTickets(false);
      setFeedback({
        type: "success",
        text: result.alreadyExisted
          ? `Tiket ${ticket.ticketCode} sudah ada di Order Pesanan ERP (${result.docId}); status web disinkronkan.`
          : `Tiket ${ticket.ticketCode} berhasil diterima ke Order Pesanan ERP dan status lacak web diperbarui.`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `Gagal menerima tiket ke Order: ${errorMessage(error)}` });
    } finally {
      setBusyTicketCode(null);
    }
  }

  async function handleSaveTracking(ticket: WebTicket) {
    setBusyTicketCode(ticket.ticketCode);
    setFeedback(null);
    try {
      const nextStatus = statusDrafts[ticket.ticketCode] || ticket.status;
      const nextNote = noteDrafts[ticket.ticketCode] ?? ticket.adminNote;
      const amount = parseRupiahAmount(costDrafts[ticket.ticketCode]);
      await updateWebTicketTracking(ticket.ticketCode, {
        status: nextStatus,
        adminNote: nextNote,
        ...(amount > 0 ? { estimatedCost: formatRupiahId(amount) } : {})
      });
      await loadTickets(false);
      setFeedback({
        type: "success",
        text: `Status lacak web untuk tiket ${ticket.ticketCode} diperbarui menjadi "${nextStatus}".`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `Gagal memperbarui status web: ${errorMessage(error)}` });
    } finally {
      setBusyTicketCode(null);
    }
  }

  if (!db) {
    return (
      <div className="inline-notice">
        <AlertCircle size={16} /> {t("Firebase belum dikonfigurasi. Isi konfigurasi di")} <code>.env.local</code>.
      </div>
    );
  }

  if (!canAccessBridge) {
    return (
      <div className="page-stack">
        <section className="page-heading">
          <div>
            <div className="eyebrow"><span className="status-dot" /> WEB BRIDGE</div>
            <h1>{t("Order Web")}<span className="brand-accent">.</span></h1>
            <p className="muted">Akun Anda belum memiliki izin untuk menerima tiket website.</p>
          </div>
          {onBack && <button type="button" className="secondary-button" onClick={onBack}>{t("Kembali")}</button>}
        </section>
        <div className="inline-notice">
          <AlertCircle size={16} /> Minta owner mengaktifkan izin <strong>Kelola Servis</strong> atau <strong>Kelola Order Pesanan</strong>.
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> WEB BRIDGE · RTDB → FIRESTORE</div>
          <h1>{t("Order Web")}<span className="brand-accent">.</span></h1>
          <p className="muted">
            Antrean booking servis, percetakan, dan checkout katalog dari <strong>wawancellcomp.my.id</strong>.
          </p>
        </div>
        <div className="web-bridge-actions">
          <span className="count-pill"><Globe size={14} /> {counts.pending} belum masuk ERP</span>
          <button
            type="button"
            className="primary-button compact-button"
            disabled={loading || !rtdbConfigured}
            onClick={() => void loadTickets(true)}
          >
            <RefreshCw size={14} className={loading ? "web-bridge-spin" : ""} />
            <span>{loading ? "Memuat..." : "Muat ulang"}</span>
          </button>
          {onBack && (
            <button type="button" className="secondary-button compact-button" onClick={onBack}>
              {t("Kembali")}
            </button>
          )}
        </div>
      </section>

      <div className="pos-sync-strip">
        <span className={`pos-sync-chip ${rtdbConfigured ? "pos-sync-active" : ""}`}>
          <i /> {rtdbConfigured
            ? `Mode hemat kuota: tarik manual maks ${DEFAULT_WEB_TICKET_LIMIT} tiket${lastFetchedAt ? ` · terakhir ${lastFetchedAt}` : ""}`
            : "RTDB belum terkonfigurasi (isi VITE_FIREBASE_DATABASE_URL)"}
        </span>
        <span className={`pos-sync-chip ${canManageServices ? "pos-sync-active" : ""}`}>
          <i /> {canManageServices ? "Terima ke Servis: Aktif" : "Servis: Butuh izin Kelola Servis"}
        </span>
        <span className={`pos-sync-chip ${canManageOrders ? "pos-sync-active" : ""}`}>
          <i /> {canManageOrders ? "Terima ke Order Pesanan: Aktif" : "Order: Butuh izin Kelola Order Pesanan"}
        </span>
      </div>

      {!rtdbConfigured && (
        <div className="inline-notice">
          <AlertCircle size={16} /> Tambahkan <code>VITE_FIREBASE_DATABASE_URL</code> pada <code>.env.local</code> atau GitHub Actions Variables agar bridge RTDB aktif.
        </div>
      )}

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
          <button type="button" className="feedback-close" aria-label={t("Tutup pesan")} onClick={() => setFeedback(null)}>
            <X size={16} />
          </button>
        </div>
      )}

      <div className="web-bridge-toolbar">
        <div className="operation-tabs" role="tablist" aria-label="Filter tiket web">
          <button type="button" role="tab" aria-selected={filter === "pending"} className={`operation-tab ${filter === "pending" ? "operation-tab-active" : ""}`} onClick={() => setFilter("pending")}>
            Belum masuk ERP ({counts.pending})
          </button>
          <button type="button" role="tab" aria-selected={filter === "all"} className={`operation-tab ${filter === "all" ? "operation-tab-active" : ""}`} onClick={() => setFilter("all")}>
            Semua ({counts.all})
          </button>
          <button type="button" role="tab" aria-selected={filter === "synced"} className={`operation-tab ${filter === "synced" ? "operation-tab-active" : ""}`} onClick={() => setFilter("synced")}>
            Sudah di ERP ({counts.synced})
          </button>
          <button type="button" role="tab" aria-selected={filter === "service"} className={`operation-tab ${filter === "service" ? "operation-tab-active" : ""}`} onClick={() => setFilter("service")}>
            Servis ({counts.service})
          </button>
          <button type="button" role="tab" aria-selected={filter === "order"} className={`operation-tab ${filter === "order" ? "operation-tab-active" : ""}`} onClick={() => setFilter("order")}>
            Order &amp; Cetak ({counts.order})
          </button>
        </div>

        <div className="guide-search">
          <Search size={15} />
          <input
            type="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Cari kode tiket, nama, WA..."
            aria-label="Cari tiket web"
          />
        </div>
      </div>

      {loading ? (
        <div className="empty-state glass-panel">
          <span className="loader-ring" />
          <p>Mengambil antrean tiket dari Firebase Realtime Database...</p>
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="empty-state glass-panel">
          <span className="empty-icon"><Globe size={22} /></span>
          <h3>{tickets.length === 0 ? "Belum ada tiket dari website" : "Tidak ada tiket pada filter ini"}</h3>
          <p className="muted">
            {tickets.length === 0
              ? "Tiket baru yang dikirim pelanggan melalui wawancellcomp.my.id akan muncul di sini saat Anda memuat ulang."
              : "Coba ubah tab filter atau kata kunci pencarian."}
          </p>
        </div>
      ) : (
        <section className="web-bridge-list">
          {filteredTickets.map((ticket) => {
            const isService = isServiceWebTicket(ticket);
            const isSynced = Boolean(ticket.erpSyncedAt);
            const isBusy = busyTicketCode === ticket.ticketCode;
            const waHref = buildWhatsAppHref(ticket.phone, ticket.ticketCode);
            const costValue = costDrafts[ticket.ticketCode] ?? "";
            const noteValue = noteDrafts[ticket.ticketCode] ?? "";
            const statusValue = statusDrafts[ticket.ticketCode] ?? ticket.status;

            return (
              <article className={`web-ticket-card glass-panel ${isSynced ? "web-ticket-synced" : ""}`} key={ticket.ticketCode}>
                <div className="web-ticket-header">
                  <div className="web-ticket-title">
                    <div className="operation-row-icon">
                      {isService ? <Wrench size={18} /> : <ShoppingBag size={18} />}
                    </div>
                    <div className="web-ticket-title-copy">
                      <div className="web-ticket-code-row">
                        <span className="web-ticket-code">{ticket.ticketCode}</span>
                        <span className="web-ticket-kind">{ticket.orderKind}</span>
                        {isSynced && (
                          <span className="web-ticket-synced-pill">
                            <Check size={11} /> Masuk {ticket.erpTarget === "services" ? "Servis" : "Order"} ERP
                          </span>
                        )}
                      </div>
                      <h3 className="web-ticket-subject">{ticket.subject || ticket.category || "Tanpa detail"}</h3>
                      <div className="web-ticket-meta">
                        <span><strong>{ticket.name}</strong></span>
                        {ticket.phone && (
                          waHref ? (
                            <a href={waHref} target="_blank" rel="noopener noreferrer">
                              <Phone size={11} /> {ticket.phone} <ExternalLink size={10} />
                            </a>
                          ) : (
                            <span>{ticket.phone}</span>
                          )
                        )}
                        <span>{formatDateTimeId(ticket.createdAt)}</span>
                        {ticket.estimatedCost && <span>Estimasi: <strong>{ticket.estimatedCost}</strong></span>}
                      </div>
                    </div>
                  </div>
                  <span className={`task-status ${ticketStatusClass(ticket.status)}`}>{ticket.status}</span>
                </div>

                <div className="web-ticket-body">
                  {ticket.category && <p><strong>Kategori:</strong> {ticket.category}</p>}
                  {ticket.schedule && ticket.schedule !== "-" && <p><strong>Jadwal:</strong> {ticket.schedule}</p>}
                  {ticket.delivery && (
                    <p>
                      <strong>Pengambilan:</strong> {ticket.delivery}
                      {ticket.shippingCost > 0 ? ` (Ongkir ${formatRupiahId(ticket.shippingCost)})` : ""}
                    </p>
                  )}
                  {ticket.notes && ticket.notes !== "-" && <p><strong>Catatan pelanggan:</strong> {ticket.notes}</p>}
                  {ticket.items.length > 0 && (
                    <div className="web-ticket-items">
                      {ticket.items.map((item, idx) => (
                        <div className="web-ticket-item-row" key={`${ticket.ticketCode}-item-${idx}`}>
                          <span>{item.name} × {item.qty}</span>
                          <strong>{formatRupiahId(item.price * item.qty)}</strong>
                        </div>
                      ))}
                      {ticket.total > 0 && (
                        <div className="web-ticket-item-row" style={{ paddingTop: 4, borderTop: "1px solid var(--border)" }}>
                          <span>Total checkout</span>
                          <strong>{formatRupiahId(ticket.total)}</strong>
                        </div>
                      )}
                    </div>
                  )}
                  {ticket.attachmentUrl && (
                    <a className="web-ticket-attachment" href={ticket.attachmentUrl} target="_blank" rel="noopener noreferrer">
                      <Paperclip size={13} />
                      <span>Lampiran Cloudinary: {ticket.attachmentName || "Lihat file"}</span>
                      <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                {!isSynced ? (
                  <div className="web-ticket-controls">
                    <div className="form-field">
                      <label className="field-label" htmlFor={`cost-${ticket.ticketCode}`}>
                        Estimasi biaya (Rp)
                      </label>
                      <RupiahInput
                        id={`cost-${ticket.ticketCode}`}
                        value={costValue}
                        disabled={isBusy}
                        placeholder={isService ? "0 jika belum dicek" : "Wajib > 0 untuk Order"}
                        onValueChange={(value) => setCostDrafts((current) => ({ ...current, [ticket.ticketCode]: value }))}
                      />
                    </div>
                    <div className="form-field">
                      <label className="field-label" htmlFor={`note-${ticket.ticketCode}`}>
                        Catatan admin (tampil di Lacak Order)
                      </label>
                      <input
                        id={`note-${ticket.ticketCode}`}
                        type="text"
                        className="text-input"
                        maxLength={500}
                        disabled={isBusy}
                        value={noteValue}
                        placeholder="Contoh: Sedang dicek teknisi / siap diproses"
                        onChange={(event) => setNoteDrafts((current) => ({ ...current, [ticket.ticketCode]: event.target.value }))}
                      />
                    </div>
                    <div className="web-ticket-cta-group">
                      {canManageServices && (
                        <button
                          type="button"
                          disabled={isBusy}
                          className={isService ? "primary-button" : "secondary-button"}
                          onClick={() => void handleAcceptService(ticket)}
                        >
                          <Wrench size={14} />
                          <span>{isBusy ? "Memproses..." : "Terima ke Servis"}</span>
                        </button>
                      )}
                      {canManageOrders && (
                        <button
                          type="button"
                          disabled={isBusy}
                          className={!isService ? "primary-button" : "secondary-button"}
                          onClick={() => void handleAcceptOrder(ticket)}
                        >
                          <ShoppingBag size={14} />
                          <span>{isBusy ? "Memproses..." : "Terima ke Order"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="web-ticket-controls">
                      <div className="form-field">
                        <label className="field-label" htmlFor={`status-${ticket.ticketCode}`}>
                          Status Lacak Web
                        </label>
                        <select
                          id={`status-${ticket.ticketCode}`}
                          className="text-input select-input"
                          disabled={isBusy}
                          value={statusValue}
                          onChange={(event) => setStatusDrafts((current) => ({ ...current, [ticket.ticketCode]: event.target.value }))}
                        >
                          {!WEB_TICKET_STATUS_OPTIONS.includes(statusValue as (typeof WEB_TICKET_STATUS_OPTIONS)[number]) && (
                            <option value={statusValue}>{statusValue}</option>
                          )}
                          {WEB_TICKET_STATUS_OPTIONS.map((option) => (
                            <option value={option} key={option}>{option}</option>
                          ))}
                        </select>
                      </div>
                      <div className="form-field">
                        <label className="field-label" htmlFor={`note-sync-${ticket.ticketCode}`}>
                          Update catatan untuk pelanggan
                        </label>
                        <input
                          id={`note-sync-${ticket.ticketCode}`}
                          type="text"
                          className="text-input"
                          maxLength={500}
                          disabled={isBusy}
                          value={noteValue}
                          placeholder="Tulis progres pengerjaan / info pengambilan..."
                          onChange={(event) => setNoteDrafts((current) => ({ ...current, [ticket.ticketCode]: event.target.value }))}
                        />
                      </div>
                      <div className="web-ticket-cta-group">
                        <button
                          type="button"
                          className="primary-button"
                          disabled={isBusy}
                          onClick={() => void handleSaveTracking(ticket)}
                        >
                          <Check size={14} />
                          <span>{isBusy ? "Menyimpan..." : "Update Status Web"}</span>
                        </button>
                        {ticket.erpTarget === "services" && onOpenServices && (
                          <button type="button" className="secondary-button" onClick={onOpenServices}>
                            <Wrench size={14} /> Buka Servis
                          </button>
                        )}
                        {ticket.erpTarget === "customerOrders" && onOpenOrders && (
                          <button type="button" className="secondary-button" onClick={onOpenOrders}>
                            <ShoppingBag size={14} /> Buka Order
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="web-ticket-footer-note">
                      Disinkronkan {formatDateTimeId(ticket.erpSyncedAt)} oleh {ticket.erpSyncedBy || "ERP"} · ID Firestore: <code>{ticket.erpDocId}</code>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
