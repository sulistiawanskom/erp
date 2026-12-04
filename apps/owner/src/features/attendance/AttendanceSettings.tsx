import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { Check, Crosshair, LocateFixed, MapPin, Plus, Radius, Save, Shield, Trash2 } from "lucide-react";
import {
  db,
  DEFAULT_ATTENDANCE_SETTINGS,
  errorMessage,
  normalizeAttendanceSettings,
  type AttendanceSettings
} from "@wawancellcomp/shared";

interface AttendanceSettingsProps {
  ownerUid: string;
}

function getLocationError(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) return "Izin lokasi ditolak. Aktifkan izin lokasi untuk browser ini.";
  if (error.code === error.POSITION_UNAVAILABLE) return "Lokasi perangkat tidak tersedia saat ini.";
  if (error.code === error.TIMEOUT) return "Permintaan lokasi melewati batas waktu. Coba lagi.";
  return "Lokasi perangkat tidak dapat diambil.";
}

export function AttendanceSettingsPage({ ownerUid }: AttendanceSettingsProps) {
  const [settings, setSettings] = useState<AttendanceSettings>({ ...DEFAULT_ATTENDANCE_SETTINGS });
  const [newType, setNewType] = useState("");
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    if (!db) return;
    return onSnapshot(
      doc(db, "settings", "attendance"),
      (snapshot) => {
        setSettings(snapshot.exists()
          ? normalizeAttendanceSettings(snapshot.data())
          : { ...DEFAULT_ATTENDANCE_SETTINGS });
      },
      (snapshotError) => setFeedback({ type: "error", text: snapshotError.message })
    );
  }, []);

  function getCurrentLocation() {
    if (!navigator.geolocation) {
      setFeedback({ type: "error", text: "Browser ini tidak mendukung Geolocation API." });
      return;
    }

    setLocating(true);
    setFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setSettings((current) => ({
          ...current,
          storeLatitude: position.coords.latitude,
          storeLongitude: position.coords.longitude
        }));
        setLocating(false);
        setFeedback({ type: "success", text: "Lokasi perangkat berhasil diambil. Simpan pengaturan untuk menerapkannya." });
      },
      (locationError) => {
        setLocating(false);
        setFeedback({ type: "error", text: getLocationError(locationError) });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  function addAttendanceType() {
    const type = newType.trim();
    if (!type) return;
    if (type.length > 30) {
      setFeedback({ type: "error", text: "Nama jenis presensi maksimal 30 karakter." });
      return;
    }
    if (settings.attendanceTypes.some((existing) => existing.toLocaleLowerCase() === type.toLocaleLowerCase())) {
      setFeedback({ type: "error", text: "Jenis presensi tersebut sudah ada." });
      return;
    }
    setSettings((current) => ({ ...current, attendanceTypes: [...current.attendanceTypes, type] }));
    setNewType("");
    setFeedback(null);
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Periksa file .env.local." });
      return;
    }
    if (settings.storeLatitude === null || settings.storeLongitude === null) {
      setFeedback({ type: "error", text: "Tentukan Latitude dan Longitude toko terlebih dahulu." });
      return;
    }
    if (
      !Number.isFinite(settings.storeLatitude)
      || !Number.isFinite(settings.storeLongitude)
      || settings.storeLatitude < -90 || settings.storeLatitude > 90
      || settings.storeLongitude < -180 || settings.storeLongitude > 180
      || !Number.isFinite(settings.radiusMeters) || settings.radiusMeters < 1 || settings.radiusMeters > 10000
    ) {
      setFeedback({ type: "error", text: "Koordinat tidak valid atau radius harus antara 1–10.000 meter." });
      return;
    }
    if (settings.attendanceTypes.length === 0) {
      setFeedback({ type: "error", text: "Tambahkan minimal satu jenis presensi." });
      return;
    }

    setSaving(true);
    try {
      await setDoc(doc(db, "settings", "attendance"), {
        ...settings,
        updatedAt: serverTimestamp(),
        updatedBy: ownerUid
      });
      setFeedback({ type: "success", text: "Pengaturan presensi berhasil disimpan dan tersinkron ke perangkat staff." });
    } catch (saveError) {
      setFeedback({ type: "error", text: `Pengaturan gagal disimpan. Detail: ${errorMessage(saveError)}` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.div className="page-stack" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> PENGATURAN PRESENSI</div>
          <h1>Lokasi & geofencing<span className="brand-accent">.</span></h1>
          <p className="muted">Tentukan titik toko, batas radius presensi, dan jenis pencatatan harian.</p>
        </div>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <Shield size={17} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <form className="page-stack attendance-settings-form" onSubmit={(event) => void saveSettings(event)}>
        <section className="form-panel glass-panel">
          <div className="form-panel-heading">
            <span className="form-heading-icon"><MapPin size={19} /></span>
            <div><h2>Koordinat toko</h2><p className="muted">Lokasi digunakan staff untuk memeriksa jarak sebelum presensi.</p></div>
          </div>
          <button type="button" className="secondary-button location-button" onClick={getCurrentLocation} disabled={locating}>
            {locating ? <span className="button-spinner" /> : <LocateFixed size={17} />}
            {locating ? "Mengambil lokasi..." : "Ambil Lokasi Saya Saat Ini"}
          </button>
          <div className="form-grid location-grid">
            <div className="form-field">
              <label className="field-label" htmlFor="store-latitude">Latitude</label>
              <input
                id="store-latitude"
                className="text-input"
                type="number"
                step="any"
                min="-90"
                max="90"
                placeholder="-6.200000"
                value={settings.storeLatitude ?? ""}
                onChange={(event) => setSettings((current) => ({
                  ...current,
                  storeLatitude: event.target.value === "" ? null : Number(event.target.value)
                }))}
                required
              />
            </div>
            <div className="form-field">
              <label className="field-label" htmlFor="store-longitude">Longitude</label>
              <input
                id="store-longitude"
                className="text-input"
                type="number"
                step="any"
                min="-180"
                max="180"
                placeholder="106.816666"
                value={settings.storeLongitude ?? ""}
                onChange={(event) => setSettings((current) => ({
                  ...current,
                  storeLongitude: event.target.value === "" ? null : Number(event.target.value)
                }))}
                required
              />
            </div>
            <div className="form-field form-field-wide">
              <label className="field-label" htmlFor="store-radius">Radius maksimal presensi (meter)</label>
              <div className="input-with-icon"><Radius size={16} /><input
                id="store-radius"
                className="text-input"
                type="number"
                min="1"
                max="10000"
                step="1"
                value={settings.radiusMeters}
                onChange={(event) => setSettings((current) => ({ ...current, radiusMeters: Number(event.target.value) }))}
                required
              /></div>
              <small className="input-hint">Staff harus berada di dalam radius ini agar dapat mengirim presensi.</small>
            </div>
          </div>
          {settings.storeLatitude !== null && settings.storeLongitude !== null && (
            <div className="coordinates-preview"><Crosshair size={15} />{settings.storeLatitude.toFixed(6)}, {settings.storeLongitude.toFixed(6)}</div>
          )}
        </section>

        <section className="form-panel glass-panel">
          <div className="form-panel-heading">
            <span className="form-heading-icon"><Check size={19} /></span>
            <div><h2>Jenis presensi</h2><p className="muted">Jenis yang dibuat akan muncul sebagai pilihan presensi staff.</p></div>
          </div>
          <div className="attendance-type-list">
            {settings.attendanceTypes.map((type) => (
              <div className="attendance-type-row" key={type}>
                <span className="attendance-type-dot" />
                <strong>{type}</strong>
                <button
                  type="button"
                  className="icon-button attendance-remove"
                  aria-label={`Hapus jenis presensi ${type}`}
                  disabled={settings.attendanceTypes.length <= 1}
                  onClick={() => setSettings((current) => ({
                    ...current,
                    attendanceTypes: current.attendanceTypes.filter((item) => item !== type)
                  }))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          <div className="add-attendance-type">
            <input
              className="text-input"
              value={newType}
              onChange={(event) => setNewType(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addAttendanceType(); } }}
              maxLength={30}
              placeholder="Contoh: Pulang, Lembur, Izin"
              aria-label="Nama jenis presensi baru"
            />
            <button type="button" className="secondary-button" onClick={addAttendanceType}><Plus size={16} /> Tambah jenis</button>
          </div>
        </section>

        <div className="form-actions attendance-save-actions">
          <span className="form-security-note"><Shield size={14} /> Lokasi karyawan hanya digunakan saat memeriksa presensi.</span>
          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? <span className="button-spinner" /> : <Save size={16} />}
            {saving ? "Menyimpan..." : "Simpan pengaturan"}
          </button>
        </div>
      </form>
    </motion.div>
  );
}
