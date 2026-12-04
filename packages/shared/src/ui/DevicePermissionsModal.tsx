import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Camera,
  Check,
  ContactRound,
  MapPin,
  Mic,
  ShieldCheck,
  X
} from "lucide-react";
import { useLanguage } from "../i18n/LanguageProvider";

type PermissionKey = "location" | "camera" | "microphone" | "contacts";
type PermissionState = "checking" | "prompt" | "granted" | "denied" | "unsupported";
type PermissionStates = Record<PermissionKey, PermissionState>;
type ContactPickerContact = { name?: string[]; email?: string[]; tel?: string[] };
type ContactPickerApi = {
  select: (
    properties: Array<"name" | "email" | "tel">,
    options?: { multiple?: boolean }
  ) => Promise<ContactPickerContact[]>;
};
type NavigatorWithContacts = Navigator & { contacts?: ContactPickerApi };

interface DevicePermissionsModalProps {
  audience: "owner" | "staff";
}

const initialStates: PermissionStates = {
  location: "checking",
  camera: "checking",
  microphone: "checking",
  contacts: "checking"
};

function getContactPicker(): ContactPickerApi | null {
  if (typeof navigator === "undefined" || !("contacts" in navigator)) return null;
  const contacts = (navigator as NavigatorWithContacts).contacts;
  return contacts && typeof contacts.select === "function" ? contacts : null;
}

function getStatusLabel(status: PermissionState, t: (text: string) => string): string {
  if (status === "checking") return t("Memeriksa...");
  if (status === "granted") return t("Aktif");
  if (status === "denied") return t("Ditolak di browser");
  if (status === "unsupported") return t("Tidak didukung browser");
  return t("Belum diizinkan");
}

function getErrorMessage(error: unknown, t: (text: string) => string): string {
  if (error instanceof Error && error.message) return error.message;
  return t("Permintaan izin tidak berhasil. Periksa pengaturan browser dan coba lagi.");
}

export function DevicePermissionsModal({ audience }: DevicePermissionsModalProps) {
  const { t } = useLanguage();
  const storageKey = `wawancellcomp-device-permissions-${audience}-dismissed-v1`;
  const [isOpen, setIsOpen] = useState(false);
  const [statuses, setStatuses] = useState<PermissionStates>(initialStates);
  const [busyPermission, setBusyPermission] = useState<PermissionKey | null>(null);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    if (window.localStorage.getItem(storageKey) !== "dismissed") setIsOpen(true);
  }, [storageKey]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const nextStatuses: PermissionStates = {
      location: "geolocation" in navigator ? "prompt" : "unsupported",
      camera: "mediaDevices" in navigator ? "prompt" : "unsupported",
      microphone: "mediaDevices" in navigator ? "prompt" : "unsupported",
      contacts: getContactPicker() ? "prompt" : "unsupported"
    };
    setStatuses(nextStatuses);
    setFeedback("");

    if ("permissions" in navigator) {
      const descriptors: Array<[Exclude<PermissionKey, "contacts">, PermissionName]> = [
        ["location", "geolocation"],
        ["camera", "camera"],
        ["microphone", "microphone"]
      ];
      void Promise.all(descriptors.map(async ([key, name]) => {
        try {
          const permission = await navigator.permissions.query({ name });
          if (active) {
            setStatuses((current) => ({ ...current, [key]: permission.state }));
          }
        } catch {
          if (active) {
            setFeedback((current) => current || t("Status izin tidak dapat diperiksa browser. Gunakan tombol aktivasi untuk menguji izin."));
          }
        }
      }));
    }

    return () => {
      active = false;
    };
  }, [isOpen, t]);

  function dismiss() {
    window.localStorage.setItem(storageKey, "dismissed");
    setIsOpen(false);
  }

  function requestLocation() {
    if (!navigator.geolocation) {
      setStatuses((current) => ({ ...current, location: "unsupported" }));
      return;
    }
    setBusyPermission("location");
    setFeedback("");
    navigator.geolocation.getCurrentPosition(
      () => {
        setStatuses((current) => ({ ...current, location: "granted" }));
        setBusyPermission(null);
      },
      (error) => {
        setStatuses((current) => ({
          ...current,
          location: error.code === error.PERMISSION_DENIED ? "denied" : "prompt"
        }));
        setFeedback(error.message || t("Lokasi tidak dapat diakses. Periksa izin lokasi browser."));
        setBusyPermission(null);
      },
      { enableHighAccuracy: true, timeout: 12_000 }
    );
  }

  async function requestMediaPermission(permission: "camera" | "microphone") {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.getUserMedia) {
      setStatuses((current) => ({ ...current, [permission]: "unsupported" }));
      return;
    }
    setBusyPermission(permission);
    setFeedback("");
    try {
      const stream = await mediaDevices.getUserMedia(permission === "camera" ? { video: true } : { audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setStatuses((current) => ({ ...current, [permission]: "granted" }));
    } catch (error) {
      const denied = error instanceof DOMException && error.name === "NotAllowedError";
      setStatuses((current) => ({ ...current, [permission]: denied ? "denied" : "prompt" }));
      setFeedback(`${t(permission === "camera" ? "Kamera" : "Mikrofon")}: ${getErrorMessage(error, t)}`);
    } finally {
      setBusyPermission(null);
    }
  }

  async function testContacts() {
    const contacts = getContactPicker();
    if (!contacts) {
      setStatuses((current) => ({ ...current, contacts: "unsupported" }));
      return;
    }
    setBusyPermission("contacts");
    setFeedback("");
    try {
      const selected = await contacts.select(["name"], { multiple: false });
      if (selected.length > 0) {
        setStatuses((current) => ({ ...current, contacts: "granted" }));
        setFeedback(t("Contact Picker berhasil diuji. Data kontak tidak disimpan."));
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setFeedback(`Contact Picker: ${getErrorMessage(error, t)}`);
      }
    } finally {
      setBusyPermission(null);
    }
  }

  const permissions: Array<{
    key: PermissionKey;
    title: string;
    description: string;
    icon: typeof MapPin;
    activate: () => void;
    action: string;
  }> = [
    {
      key: "location",
      title: t("Lokasi (GPS)"),
      description: t("Dipakai untuk memeriksa jarak presensi dari toko."),
      icon: MapPin,
      activate: requestLocation,
      action: t("Aktifkan lokasi")
    },
    {
      key: "camera",
      title: t("Kamera"),
      description: t("Dipakai saat mengambil foto bukti tugas. Kamera langsung ditutup setelah uji izin."),
      icon: Camera,
      activate: () => void requestMediaPermission("camera"),
      action: t("Aktifkan kamera")
    },
    {
      key: "microphone",
      title: t("Mikrofon"),
      description: t("Izin opsional untuk kebutuhan fitur suara di masa mendatang."),
      icon: Mic,
      activate: () => void requestMediaPermission("microphone"),
      action: t("Aktifkan mikrofon")
    },
    {
      key: "contacts",
      title: t("Kontak"),
      description: getContactPicker()
        ? t("Uji pemilih kontak bawaan browser. Data yang dipilih tidak disimpan.")
        : t("Contact Picker tersedia di Chrome Android; browser ini belum mendukungnya."),
      icon: ContactRound,
      activate: () => void testContacts(),
      action: getContactPicker() ? t("Uji pilih kontak") : t("Tidak didukung")
    }
  ];

  return (
    <>
      <button
        type="button"
        className="icon-button device-permissions-trigger"
        aria-label={t("Buka pengaturan izin perangkat")}
        title={t("Izin perangkat")}
        onClick={() => setIsOpen(true)}
      >
        <ShieldCheck size={17} />
      </button>
      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              className="device-modal-backdrop"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) dismiss();
              }}
            >
              <motion.section
                className="device-modal glass-panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="device-modal-title"
                initial={{ opacity: 0, y: 14, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
              >
                <header className="device-modal-header">
                  <div className="device-modal-heading-icon"><ShieldCheck size={19} /></div>
                  <div>
                    <div className="eyebrow">{t("PENGATURAN PERANGKAT")}</div>
                    <h2 id="device-modal-title">{t("Izin yang dibutuhkan")}</h2>
                  </div>
                  <button type="button" className="icon-button" aria-label={t("Tutup pengaturan izin")} onClick={dismiss}><X size={17} /></button>
                </header>
                <p className="device-modal-intro">{t("Izin hanya diminta setelah Anda menekan tombol aktivasi. Anda bisa mengubahnya kapan saja dari pengaturan browser.")}</p>
                <div className="device-permission-list">
                  {permissions.map(({ key, title, description, icon: Icon, activate, action }) => {
                    const status = statuses[key];
                    const unsupported = status === "unsupported";
                    return (
                      <article className="device-permission-row" key={key}>
                        <span className="device-permission-icon"><Icon size={17} /></span>
                        <div className="device-permission-copy">
                          <strong>{title}</strong>
                          <span>{description}</span>
                          <span className={`device-permission-status device-status-${status}`}>
                            {status === "granted" ? <Check size={13} /> : status === "denied" || status === "unsupported" ? <AlertCircle size={13} /> : null}
                            {getStatusLabel(status, t)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="secondary-button device-permission-action"
                          onClick={activate}
                          disabled={unsupported || status === "checking" || busyPermission !== null}
                        >
                          {busyPermission === key ? <span className="button-spinner" /> : action}
                        </button>
                      </article>
                    );
                  })}
                </div>
                {feedback && <p className="device-modal-feedback" role="status">{feedback}</p>}
                <footer className="device-modal-footer">
                  <span>{t("Kontak tidak disimpan dan izin perangkat dapat dicabut kembali di browser.")}</span>
                  <button type="button" className="primary-button" onClick={dismiss}>{t("Selesai")}</button>
                </footer>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
