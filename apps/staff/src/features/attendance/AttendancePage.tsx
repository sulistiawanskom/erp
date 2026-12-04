import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, Check, Clock3, Crosshair, LocateFixed, MapPin, Shield } from "lucide-react";
import type { AttendanceController } from "./useAttendance";

interface AttendancePageProps {
  attendance: AttendanceController;
}

function formatDistance(distance: number): string {
  return distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
}

export function AttendancePage({ attendance }: AttendancePageProps) {
  const [selectedType, setSelectedType] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    if (attendance.pendingTypes.length === 0) {
      setSelectedType("");
    } else if (!attendance.pendingTypes.includes(selectedType)) {
      setSelectedType(attendance.pendingTypes[0] ?? "");
    }
  }, [attendance.pendingTypes.join("|"), selectedType]);

  const chosenType = attendance.pendingTypes.includes(selectedType)
    ? selectedType
    : attendance.pendingTypes[0] ?? "";
  const hasStoreLocation = attendance.settings.storeLatitude !== null
    && attendance.settings.storeLongitude !== null;
  const locationHeadline = !attendance.settingsReady
    ? "Memuat pengaturan presensi..."
    : attendance.settingsError
      ? "Pengaturan lokasi tidak dapat dimuat"
      : !hasStoreLocation
        ? "Lokasi toko belum dikonfigurasi"
        : attendance.distanceMeters !== null
          ? attendance.withinRadius
            ? `Anda berada di area toko - ${formatDistance(attendance.distanceMeters)}`
            : `Di luar area toko - ${formatDistance(attendance.distanceMeters)}`
          : attendance.geolocationStatus === "checking"
            ? "Mencari lokasi perangkat..."
            : "Jarak toko belum tersedia";
  const locationDetails = attendance.settingsError
    || (!hasStoreLocation
      ? "Minta owner mengatur titik lokasi toko."
      : attendance.distanceMeters !== null
        ? `Radius maksimal ${formatDistance(attendance.settings.radiusMeters)}${attendance.position ? ` · Akurasi GPS ±${Math.round(attendance.position.accuracy)} m` : ""}`
        : attendance.geolocationError || "Izinkan akses lokasi perangkat untuk memeriksa area.");

  async function handleAttendance() {
    if (!chosenType) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await attendance.submitAttendance(chosenType);
      setFeedback({ type: "success", text: `Presensi ${chosenType} berhasil dicatat.` });
    } catch (submitError) {
      setFeedback({
        type: "error",
        text: submitError instanceof Error ? submitError.message : "Presensi gagal dikirim."
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> PRESENSI HARI INI</div>
          <h1>Presensi lokasi<span className="brand-accent">.</span></h1>
          <p className="muted">Presensi hanya dapat dikirim saat perangkat berada di area toko.</p>
        </div>
        <span className="role-pill"><Clock3 size={14} /> {new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" })}</span>
      </section>

      <section className={`geofence-status glass-panel ${attendance.withinRadius ? "geofence-inside" : "geofence-outside"}`} aria-live="polite">
        <div className="geofence-status-icon">
          {attendance.withinRadius ? <MapPin size={22} /> : <LocateFixed size={22} />}
        </div>
        <div className="geofence-status-copy">
          <strong>{locationHeadline}</strong>
          <span>{locationDetails}</span>
        </div>
        <span className={`geofence-state-pill ${attendance.withinRadius ? "geofence-pill-inside" : "geofence-pill-outside"}`}>
          <i /> {attendance.distanceMeters === null ? "MENUNGGU LOKASI" : attendance.withinRadius ? "DALAM AREA" : "DI LUAR AREA"}
        </span>
      </section>

      {attendance.recordsError && (
        <div className="feedback-banner feedback-error" role="alert"><AlertCircle size={17} /><span>Data presensi gagal dimuat: {attendance.recordsError}</span></div>
      )}
      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}<span>{feedback.text}</span>
        </div>
      )}

      {attendance.settingsReady && attendance.settings.attendanceTypes.length === 0 ? (
        <section className="empty-state glass-panel"><div className="empty-icon"><Shield size={22} /></div><h3>Jenis presensi belum tersedia</h3><p className="muted">Minta owner menambahkan jenis presensi di pengaturan.</p></section>
      ) : attendance.pendingTypes.length === 0 && attendance.recordsReady ? (
        <section className="attendance-done-panel glass-panel">
          <div className="attendance-done-icon"><Check size={27} /></div>
          <div className="eyebrow">LENGKAP</div>
          <h2>Semua presensi selesai<span className="brand-accent">.</span></h2>
          <p className="muted">Anda sudah mencatat seluruh jenis presensi yang aktif untuk hari ini.</p>
        </section>
      ) : (
        <section className="attendance-action-panel glass-panel">
          <div className="attendance-action-header">
            <div className="attendance-action-icon"><Crosshair size={21} /></div>
            <div><div className="eyebrow">KONFIRMASI LOKASI</div><h2>{chosenType || "Presensi"}</h2></div>
          </div>
          {attendance.pendingTypes.length > 1 && (
            <label className="attendance-type-picker">
              <span className="field-label">Jenis presensi</span>
              <select className="text-input select-input" value={chosenType} onChange={(event) => setSelectedType(event.target.value)}>
                {attendance.pendingTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
          )}
          {attendance.pendingTypes.length === 1 && <p className="attendance-type-caption">Jenis presensi: <strong>{chosenType}</strong></p>}
          <button
            type="button"
            className="attendance-submit-button"
            onClick={() => void handleAttendance()}
            disabled={!attendance.withinRadius || !attendance.recordsReady || !chosenType || submitting}
          >
            {submitting ? <span className="button-spinner" /> : <Check size={22} />}
            <span>{submitting ? "Mencatat presensi..." : `Presensi ${chosenType || ""}`}</span>
          </button>
          <p className="attendance-privacy-note"><Shield size={14} /> Lokasi hanya digunakan untuk memvalidasi presensi ini.</p>
        </section>
      )}

      <section className="attendance-history glass-panel">
        <div className="section-title-row"><div><h2>Catatan hari ini</h2><p className="muted">Status setiap jenis presensi Anda.</p></div></div>
        {attendance.settings.attendanceTypes.map((type) => {
          const record = attendance.attendanceRecords[type];
          return (
            <div className="attendance-history-row" key={type}>
              <div className={`attendance-history-check ${record ? "history-complete" : ""}`}>{record ? <Check size={14} /> : <Clock3 size={14} />}</div>
              <div className="attendance-history-copy"><strong>{type}</strong><span>{record ? `Tercatat · ${record.distanceMeters} m dari toko` : "Belum dicatat"}</span></div>
              <span className={`task-status ${record ? "status-completed" : "status-assigned"}`}>{record ? "Selesai" : "Menunggu"}</span>
            </div>
          );
        })}
      </section>
    </motion.div>
  );
}
