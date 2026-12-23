import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Camera,
  Check,
  ExternalLink,
  Globe,
  Mail,
  Paperclip,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  Ticket,
  Wrench,
  X
} from "lucide-react";
import { errorMessage } from "../../auth/AuthProvider";
import { db, rtdbConfigured } from "../../firebase";
import { useLanguage } from "../../i18n/LanguageProvider";
import { EMPTY_PERMISSIONS, type StaffPermissions } from "../../types";
import { RupiahInput } from "../../ui/RupiahInput";
import {
  acceptPhotoboothBookingToCustomerOrder,
  acceptWebTicketToCustomerOrder,
  acceptWebTicketToService,
  DEFAULT_PHOTOBOOTH_LIMIT,
  DEFAULT_WEB_TICKET_LIMIT,
  fetchPhotoboothBookings,
  fetchWebTickets,
  formatRupiahId,
  isActivePhotoboothStatus,
  isServiceWebTicket,
  parseRupiahAmount,
  PHOTOBOOTH_STATUS_OPTIONS,
  updatePhotoboothBookingStatus,
  updateWebTicketTracking,
  WEB_TICKET_STATUS_OPTIONS,
  type PhotoboothBooking,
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

type BridgeSource = "website" | "photobooth";
type TicketFilter = "pending" | "all" | "synced" | "service" | "order";
type PhotoboothFilter = "pending" | "all" | "synced" | "active" | "completed";
type Feedback = { type: "error" | "success"; text: string };

function formatDateTimeId(value: string | number): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function buildWhatsAppHref(phone: string, message: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8 || /^0+$/.test(digits)) return null;
  const international = digits.startsWith("62")
    ? digits
    : digits.startsWith("0")
      ? `62${digits.slice(1)}`
      : `62${digits}`;
  const text = encodeURIComponent(message);
  return `https://wa.me/${international}?text=${text}`;
}

function ticketStatusClass(status: string): string {
  const lowered = status.toLowerCase();
  if (lowered.includes("selesai") || lowered.includes("siap")) return "status-completed";
  if (lowered.includes("batal") || lowered.includes("tolak") || lowered.includes("telat")) return "status-revision";
  if (lowered.includes("proses") || lowered.includes("cek") || lowered.includes("panggil") || lowered.includes("terima")) {
    return "status-review";
  }
  return "status-assigned";
}

function formatPhotoboothError(error: unknown): string {
  const raw = errorMessage(error);
  if (raw.toLowerCase().includes("permission_denied") || raw.toLowerCase().includes("permission denied")) {
    return "Akses RTDB path pendaftaran ditolak Rules. Pastikan login dengan email admin yang diizinkan di database.rules.json (wawancellcomp@gmail.com / admin@wawancellcomp.my.id) atau perluas rules untuk akun staf ERP.";
  }
  return `Gagal membaca antrean Photobooth RTDB: ${raw}`;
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

  const [source, setSource] = useState<BridgeSource>("website");
  const [tickets, setTickets] = useState<WebTicket[]>([]);
  const [photoboothBookings, setPhotoboothBookings] = useState<PhotoboothBooking[]>([]);
  const [websiteError, setWebsiteError] = useState<string | null>(null);
  const [photoboothError, setPhotoboothError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState<string>("");

  const [filter, setFilter] = useState<TicketFilter>("pending");
  const [pbFilter, setPbFilter] = useState<PhotoboothFilter>("pending");
  const [searchTerm, setSearchTerm] = useState("");

  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({});
  const [busyTicketCode, setBusyTicketCode] = useState<string | null>(null);

  const [pbCostDrafts, setPbCostDrafts] = useState<Record<string, string>>({});
  const [pbNoteDrafts, setPbNoteDrafts] = useState<Record<string, string>>({});
  const [pbStatusDrafts, setPbStatusDrafts] = useState<Record<string, string>>({});
  const [busyPhotoboothId, setBusyPhotoboothId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const loadQueues = useCallback(async (showToastOnSuccess = false) => {
    if (!rtdbConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [websiteResult, photoboothResult] = await Promise.allSettled([
        fetchWebTickets(DEFAULT_WEB_TICKET_LIMIT),
        fetchPhotoboothBookings(DEFAULT_PHOTOBOOTH_LIMIT)
      ]);

      let loadedTicketsCount = 0;
      let loadedPhotoboothCount = 0;

      if (websiteResult.status === "fulfilled") {
        const loaded = websiteResult.value;
        loadedTicketsCount = loaded.length;
        setTickets(loaded);
        setWebsiteError(null);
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
      } else {
        setWebsiteError(`Gagal membaca antrean RTDB wawancellcomp/tickets: ${errorMessage(websiteResult.reason)}`);
      }

      if (photoboothResult.status === "fulfilled") {
        const loaded = photoboothResult.value;
        loadedPhotoboothCount = loaded.length;
        setPhotoboothBookings(loaded);
        setPhotoboothError(null);
        setPbCostDrafts((current) => {
          const next = { ...current };
          for (const booking of loaded) {
            if (next[booking.id] === undefined) {
              const initialAmount = booking.erpEstimatedPrice > 0 ? booking.erpEstimatedPrice : booking.packagePrice;
              next[booking.id] = initialAmount > 0 ? String(initialAmount) : "";
            }
          }
          return next;
        });
        setPbNoteDrafts((current) => {
          const next = { ...current };
          for (const booking of loaded) {
            if (next[booking.id] === undefined) {
              next[booking.id] = booking.pesanAdmin;
            }
          }
          return next;
        });
        setPbStatusDrafts((current) => {
          const next = { ...current };
          for (const booking of loaded) {
            next[booking.id] = booking.status;
          }
          return next;
        });
      } else {
        setPhotoboothError(formatPhotoboothError(photoboothResult.reason));
      }

      setLastFetchedAt(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));

      if (showToastOnSuccess) {
        if (websiteResult.status === "fulfilled" && photoboothResult.status === "fulfilled") {
          setFeedback({
            type: "success",
            text: `Berhasil memuat ${loadedTicketsCount} tiket web dan ${loadedPhotoboothCount} booking Photobooth.`
          });
        } else if (websiteResult.status === "fulfilled") {
          setFeedback({
            type: "success",
            text: `Berhasil memuat ${loadedTicketsCount} tiket wawancellcomp.my.id (tab Photobooth perlu cek izin RTDB).`
          });
        } else if (photoboothResult.status === "fulfilled") {
          setFeedback({
            type: "success",
            text: `Berhasil memuat ${loadedPhotoboothCount} booking Photobooth.`
          });
        } else {
          setFeedback({
            type: "error",
            text: "Gagal memuat antrean RTDB. Periksa koneksi internet dan Firebase RTDB Rules."
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canAccessBridge && rtdbConfigured) {
      void loadQueues(false);
    } else {
      setLoading(false);
    }
  }, [canAccessBridge, loadQueues]);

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

  const pbCounts = useMemo(() => {
    let pending = 0;
    let synced = 0;
    let active = 0;
    let completed = 0;
    for (const booking of photoboothBookings) {
      if (booking.erpSyncedAt) synced += 1;
      else pending += 1;
      if (isActivePhotoboothStatus(booking.status)) active += 1;
      if (booking.status.toLowerCase().startsWith("selesai")) completed += 1;
    }
    return { all: photoboothBookings.length, pending, synced, active, completed };
  }, [photoboothBookings]);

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

  const filteredPhotoboothBookings = useMemo(() => {
    const queryText = searchTerm.trim().toLowerCase();
    return photoboothBookings.filter((booking) => {
      if (pbFilter === "pending" && booking.erpSyncedAt) return false;
      if (pbFilter === "synced" && !booking.erpSyncedAt) return false;
      if (pbFilter === "active" && !isActivePhotoboothStatus(booking.status)) return false;
      if (pbFilter === "completed" && !booking.status.toLowerCase().startsWith("selesai")) return false;
      if (!queryText) return true;
      return (
        booking.antrean.toLowerCase().includes(queryText)
        || booking.nama.toLowerCase().includes(queryText)
        || booking.nohp.toLowerCase().includes(queryText)
        || booking.email.toLowerCase().includes(queryText)
        || booking.ig.toLowerCase().includes(queryText)
        || booking.paket.toLowerCase().includes(queryText)
        || booking.voucher.toLowerCase().includes(queryText)
        || booking.status.toLowerCase().includes(queryText)
        || booking.waktu.toLowerCase().includes(queryText)
      );
    });
  }, [photoboothBookings, pbFilter, searchTerm]);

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
      await loadQueues(false);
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
      await loadQueues(false);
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
      await loadQueues(false);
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

  async function handleAcceptPhotobooth(booking: PhotoboothBooking) {
    setBusyPhotoboothId(booking.id);
    setFeedback(null);
    try {
      const amount = parseRupiahAmount(pbCostDrafts[booking.id]);
      if (amount <= 0) {
        throw new Error("Masukkan estimasi harga Photobooth (lebih dari Rp 0) terlebih dahulu.");
      }
      const pesanAdmin = pbNoteDrafts[booking.id] ?? booking.pesanAdmin;
      const result = await acceptPhotoboothBookingToCustomerOrder(booking, {
        actorUid,
        actorName,
        unitPrice: amount,
        pesanAdmin
      });
      await loadQueues(false);
      setFeedback({
        type: "success",
        text: result.alreadyExisted
          ? `Booking Photobooth ${booking.antrean} sudah ada di Order Pesanan ERP (${result.docId}); status disinkronkan.`
          : `Booking Photobooth ${booking.antrean} (${booking.nama}) diterima ke Order Pesanan ERP dan status antrean diperbarui.`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `Gagal menerima booking Photobooth: ${errorMessage(error)}` });
    } finally {
      setBusyPhotoboothId(null);
    }
  }

  async function handleUpdatePhotoboothStatus(booking: PhotoboothBooking) {
    setBusyPhotoboothId(booking.id);
    setFeedback(null);
    try {
      const nextStatus = pbStatusDrafts[booking.id] || booking.status;
      const nextNote = pbNoteDrafts[booking.id] ?? booking.pesanAdmin;
      await updatePhotoboothBookingStatus(booking.id, {
        status: nextStatus,
        pesanAdmin: nextNote
      });
      await loadQueues(false);
      setFeedback({
        type: "success",
        text: `Status antrean Photobooth ${booking.antrean} diperbarui menjadi "${nextStatus}".`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `Gagal memperbarui status Photobooth: ${errorMessage(error)}` });
    } finally {
      setBusyPhotoboothId(null);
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
            <p className="muted">Akun Anda belum memiliki izin untuk menerima tiket website atau booking photobooth.</p>
          </div>
          {onBack && <button type="button" className="secondary-button" onClick={onBack}>{t("Kembali")}</button>}
        </section>
        <div className="inline-notice">
          <AlertCircle size={16} /> Minta owner mengaktifkan izin <strong>Kelola Servis</strong> atau <strong>Kelola Order Pesanan</strong>.
        </div>
      </div>
    );
  }

  const totalPending = counts.pending + pbCounts.pending;

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> WEB BRIDGE · RTDB → FIRESTORE</div>
          <h1>{t("Order Web")}<span className="brand-accent">.</span></h1>
          <p className="muted">
            Antrean booking servis &amp; katalog <strong>wawancellcomp.my.id</strong> serta antrean <strong>Booking Photobooth</strong>.
          </p>
        </div>
        <div className="web-bridge-actions">
          <span className="count-pill"><Globe size={14} /> {totalPending} belum masuk ERP</span>
          <button
            type="button"
            className="primary-button compact-button"
            disabled={loading || !rtdbConfigured}
            onClick={() => void loadQueues(true)}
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
            ? `Mode hemat kuota: tarik manual maks ${DEFAULT_WEB_TICKET_LIMIT} data/sumber${lastFetchedAt ? ` · terakhir ${lastFetchedAt}` : ""}`
            : "RTDB belum terkonfigurasi (isi VITE_FIREBASE_DATABASE_URL)"}
        </span>
        <span className={`pos-sync-chip ${canManageServices ? "pos-sync-active" : ""}`}>
          <i /> {canManageServices ? "Terima ke Servis: Aktif" : "Servis: Butuh izin Kelola Servis"}
        </span>
        <span className={`pos-sync-chip ${canManageOrders ? "pos-sync-active" : ""}`}>
          <i /> {canManageOrders ? "Terima ke Order & Photobooth: Aktif" : "Order / Photobooth: Butuh izin Kelola Order Pesanan"}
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

      <div className="web-bridge-source-tabs" role="tablist" aria-label="Sumber antrean web">
        <button
          type="button"
          role="tab"
          aria-selected={source === "website"}
          className={`web-bridge-source-tab ${source === "website" ? "web-bridge-source-tab-active" : ""}`}
          onClick={() => setSource("website")}
        >
          <Globe size={15} />
          <span>wawancellcomp.my.id</span>
          <span className="web-bridge-source-badge">{counts.pending}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={source === "photobooth"}
          className={`web-bridge-source-tab ${source === "photobooth" ? "web-bridge-source-tab-active" : ""}`}
          onClick={() => setSource("photobooth")}
        >
          <Camera size={15} />
          <span>Booking Photobooth</span>
          <span className="web-bridge-source-badge">{photoboothError ? "!" : pbCounts.pending}</span>
        </button>
      </div>

      {source === "website" ? (
        <>
          {websiteError && (
            <div className="inline-notice">
              <AlertCircle size={16} /> {websiteError}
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
                const waHref = buildWhatsAppHref(
                  ticket.phone,
                  `Halo, terkait tiket ${ticket.ticketCode} di WAWANCELLCOMP:`
                );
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
        </>
      ) : (
        <>
          {photoboothError && (
            <div className="inline-notice">
              <AlertCircle size={16} /> {photoboothError}
            </div>
          )}

          <div className="web-bridge-toolbar">
            <div className="operation-tabs" role="tablist" aria-label="Filter booking photobooth">
              <button type="button" role="tab" aria-selected={pbFilter === "pending"} className={`operation-tab ${pbFilter === "pending" ? "operation-tab-active" : ""}`} onClick={() => setPbFilter("pending")}>
                Belum masuk ERP ({pbCounts.pending})
              </button>
              <button type="button" role="tab" aria-selected={pbFilter === "all"} className={`operation-tab ${pbFilter === "all" ? "operation-tab-active" : ""}`} onClick={() => setPbFilter("all")}>
                Semua ({pbCounts.all})
              </button>
              <button type="button" role="tab" aria-selected={pbFilter === "synced"} className={`operation-tab ${pbFilter === "synced" ? "operation-tab-active" : ""}`} onClick={() => setPbFilter("synced")}>
                Sudah di ERP ({pbCounts.synced})
              </button>
              <button type="button" role="tab" aria-selected={pbFilter === "active"} className={`operation-tab ${pbFilter === "active" ? "operation-tab-active" : ""}`} onClick={() => setPbFilter("active")}>
                Aktif / Antre ({pbCounts.active})
              </button>
              <button type="button" role="tab" aria-selected={pbFilter === "completed"} className={`operation-tab ${pbFilter === "completed" ? "operation-tab-active" : ""}`} onClick={() => setPbFilter("completed")}>
                Selesai ({pbCounts.completed})
              </button>
            </div>

            <div className="guide-search">
              <Search size={15} />
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Cari antrean, nama, paket, email, WA..."
                aria-label="Cari booking photobooth"
              />
            </div>
          </div>

          {loading ? (
            <div className="empty-state glass-panel">
              <span className="loader-ring" />
              <p>Mengambil antrean Booking Photobooth (path pendaftaran) dari RTDB...</p>
            </div>
          ) : filteredPhotoboothBookings.length === 0 ? (
            <div className="empty-state glass-panel">
              <span className="empty-icon"><Camera size={22} /></span>
              <h3>{photoboothBookings.length === 0 ? "Belum ada booking Photobooth" : "Tidak ada booking pada filter ini"}</h3>
              <p className="muted">
                {photoboothBookings.length === 0
                  ? "Antrean dari photobooth.wawancellcomp.my.id (path pendaftaran) akan tampil di sini saat dimuat ulang."
                  : "Coba ubah tab filter atau kata kunci pencarian."}
              </p>
            </div>
          ) : (
            <section className="web-bridge-list">
              {filteredPhotoboothBookings.map((booking) => {
                const isSynced = Boolean(booking.erpSyncedAt);
                const isBusy = busyPhotoboothId === booking.id;
                const waHref = buildWhatsAppHref(
                  booking.nohp,
                  `Halo ${booking.nama}, terkait booking Photobooth antrean ${booking.antrean} (${booking.paket}) di WAWANCELLCOMP:`
                );
                const costValue = pbCostDrafts[booking.id] ?? "";
                const noteValue = pbNoteDrafts[booking.id] ?? "";
                const statusValue = pbStatusDrafts[booking.id] ?? booking.status;

                return (
                  <article className={`web-ticket-card glass-panel ${isSynced ? "web-ticket-synced" : ""}`} key={booking.id}>
                    <div className="web-ticket-header">
                      <div className="web-ticket-title">
                        <div className="operation-row-icon">
                          <Camera size={18} />
                        </div>
                        <div className="web-ticket-title-copy">
                          <div className="web-ticket-code-row">
                            <span className="web-ticket-code">{booking.antrean}</span>
                            <span className="web-ticket-kind">{booking.tipe}</span>
                            {booking.voucher && (
                              <span className="web-ticket-voucher-pill">
                                <Ticket size={11} /> {booking.voucher}
                              </span>
                            )}
                            {isSynced && (
                              <span className="web-ticket-synced-pill">
                                <Check size={11} /> Masuk Order ERP
                              </span>
                            )}
                          </div>
                          <h3 className="web-ticket-subject">{booking.paket}</h3>
                          <div className="web-ticket-meta">
                            <span><strong>{booking.nama}</strong></span>
                            {booking.nohp && !/^0+$/.test(booking.nohp.trim()) && (
                              waHref ? (
                                <a href={waHref} target="_blank" rel="noopener noreferrer">
                                  <Phone size={11} /> {booking.nohp} <ExternalLink size={10} />
                                </a>
                              ) : (
                                <span>{booking.nohp}</span>
                              )
                            )}
                            {booking.email && (
                              <span><Mail size={11} style={{ verticalAlign: "-1px" }} /> {booking.email}</span>
                            )}
                            {booking.ig && <span>IG: <strong>{booking.ig.startsWith("@") ? booking.ig : `@${booking.ig}`}</strong></span>}
                            {booking.timestamp > 0 && <span>Daftar: {formatDateTimeId(booking.timestamp)}</span>}
                          </div>
                        </div>
                      </div>
                      <span className={`task-status ${ticketStatusClass(booking.status)}`}>{booking.status}</span>
                    </div>

                    <div className="web-ticket-body">
                      <p>
                        <Calendar size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
                        <strong>Jadwal Sesi:</strong> {formatDateTimeId(booking.waktu)}
                      </p>
                      <p>
                        <strong>Cetak &amp; Add-on:</strong> Ukuran {booking.ukuranCetak}
                        {booking.tambahOrang > 0 ? ` · +${booking.tambahOrang} orang` : ""}
                        {booking.tambahCetak > 0 ? ` · +${booking.tambahCetak} cetak` : ""}
                      </p>
                      {booking.packagePrice > 0 && (
                        <p><strong>Harga paket katalog:</strong> {formatRupiahId(booking.packagePrice)}</p>
                      )}
                      {booking.lomba && (
                        <p><strong>Promo / Lomba:</strong> Pelanggan menyetujui partisipasi lomba Instagram</p>
                      )}
                      {booking.pesanAdmin && (
                        <p><strong>Pesan admin tersimpan:</strong> {booking.pesanAdmin}</p>
                      )}
                    </div>

                    {!isSynced ? (
                      <>
                        <div className="web-ticket-controls">
                          <div className="form-field">
                            <label className="field-label" htmlFor={`pb-cost-${booking.id}`}>
                              Estimasi total sesi (Rp)
                            </label>
                            <RupiahInput
                              id={`pb-cost-${booking.id}`}
                              value={costValue}
                              disabled={isBusy || !canManageOrders}
                              placeholder="Wajib > 0 untuk Order ERP"
                              onValueChange={(value) => setPbCostDrafts((current) => ({ ...current, [booking.id]: value }))}
                            />
                          </div>
                          <div className="form-field">
                            <label className="field-label" htmlFor={`pb-note-${booking.id}`}>
                              Pesan admin (tampil di dasbor pelanggan)
                            </label>
                            <input
                              id={`pb-note-${booking.id}`}
                              type="text"
                              className="text-input"
                              maxLength={500}
                              disabled={isBusy}
                              value={noteValue}
                              placeholder="Contoh: Jadwal dikonfirmasi, silakan datang 10 menit lebih awal"
                              onChange={(event) => setPbNoteDrafts((current) => ({ ...current, [booking.id]: event.target.value }))}
                            />
                          </div>
                          <div className="web-ticket-cta-group">
                            {canManageOrders ? (
                              <button
                                type="button"
                                className="primary-button"
                                disabled={isBusy}
                                onClick={() => void handleAcceptPhotobooth(booking)}
                              >
                                <ShoppingBag size={14} />
                                <span>{isBusy ? "Memproses..." : "Terima ke Order ERP"}</span>
                              </button>
                            ) : (
                              <span className="muted" style={{ fontSize: 10 }}>
                                Butuh izin Kelola Order Pesanan
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="web-ticket-subcontrols">
                          <label htmlFor={`pb-status-quick-${booking.id}`}>Atau ubah status antrean saja:</label>
                          <select
                            id={`pb-status-quick-${booking.id}`}
                            className="text-input select-input"
                            disabled={isBusy}
                            value={statusValue}
                            onChange={(event) => setPbStatusDrafts((current) => ({ ...current, [booking.id]: event.target.value }))}
                          >
                            {!PHOTOBOOTH_STATUS_OPTIONS.includes(statusValue as (typeof PHOTOBOOTH_STATUS_OPTIONS)[number]) && (
                              <option value={statusValue}>{statusValue}</option>
                            )}
                            {PHOTOBOOTH_STATUS_OPTIONS.map((option) => (
                              <option value={option} key={option}>{option}</option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={isBusy}
                            onClick={() => void handleUpdatePhotoboothStatus(booking)}
                          >
                            <Check size={13} />
                            <span>{isBusy ? "Menyimpan..." : "Simpan Status"}</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="web-ticket-controls">
                          <div className="form-field">
                            <label className="field-label" htmlFor={`pb-status-${booking.id}`}>
                              Status Antrean Photobooth
                            </label>
                            <select
                              id={`pb-status-${booking.id}`}
                              className="text-input select-input"
                              disabled={isBusy}
                              value={statusValue}
                              onChange={(event) => setPbStatusDrafts((current) => ({ ...current, [booking.id]: event.target.value }))}
                            >
                              {!PHOTOBOOTH_STATUS_OPTIONS.includes(statusValue as (typeof PHOTOBOOTH_STATUS_OPTIONS)[number]) && (
                                <option value={statusValue}>{statusValue}</option>
                              )}
                              {PHOTOBOOTH_STATUS_OPTIONS.map((option) => (
                                <option value={option} key={option}>{option}</option>
                              ))}
                            </select>
                          </div>
                          <div className="form-field">
                            <label className="field-label" htmlFor={`pb-note-sync-${booking.id}`}>
                              Pesan admin (tampil di dasbor pelanggan)
                            </label>
                            <input
                              id={`pb-note-sync-${booking.id}`}
                              type="text"
                              className="text-input"
                              maxLength={500}
                              disabled={isBusy}
                              value={noteValue}
                              placeholder="Tulis info antrean, jadwal, atau catatan sesi..."
                              onChange={(event) => setPbNoteDrafts((current) => ({ ...current, [booking.id]: event.target.value }))}
                            />
                          </div>
                          <div className="web-ticket-cta-group">
                            <button
                              type="button"
                              className="primary-button"
                              disabled={isBusy}
                              onClick={() => void handleUpdatePhotoboothStatus(booking)}
                            >
                              <Check size={14} />
                              <span>{isBusy ? "Menyimpan..." : "Update Status Booth"}</span>
                            </button>
                            {onOpenOrders && (
                              <button type="button" className="secondary-button" onClick={onOpenOrders}>
                                <ShoppingBag size={14} /> Buka Order
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="web-ticket-footer-note">
                          Disinkronkan {formatDateTimeId(booking.erpSyncedAt)} oleh {booking.erpSyncedBy || "ERP"}
                          {booking.erpEstimatedPrice > 0 ? ` · Nilai: ${formatRupiahId(booking.erpEstimatedPrice)}` : ""}
                          {" · "}ID Firestore: <code>{booking.erpDocId}</code>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}
    </div>
  );
}
