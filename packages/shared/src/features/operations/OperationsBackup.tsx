import { useRef, useState, type ChangeEvent } from "react";
import { AlertCircle, Check, Download, FileJson, LoaderCircle, Upload } from "lucide-react";
import { db, getFirebaseConfig } from "../../firebase";
import { useLanguage } from "../../i18n/LanguageProvider";
import { recordAuditEvent } from "./audit";
import {
  createFirestoreBackup,
  parseFirestoreBackup,
  restoreMissingFirestoreDocuments,
  type FirestoreBackup
} from "./backup";

interface OperationsBackupProps {
  actorUid: string;
}

type BackupFeedback = { type: "error" | "success"; text: string };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function documentCount(backup: FirestoreBackup): number {
  return Object.values(backup.collections).reduce((total, documents) => total + documents.length, 0);
}

export function OperationsBackup({ actorUid }: OperationsBackupProps) {
  const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<FirestoreBackup | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<BackupFeedback | null>(null);

  async function exportBackup() {
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const currentBackup = await createFirestoreBackup(db, getFirebaseConfig().projectId);
      const json = JSON.stringify(currentBackup, null, 2);
      await recordAuditEvent(db, {
        actorUid,
        action: "backup_exported",
        entity: "backup",
        entityId: currentBackup.exportedAt
      });
      const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `wawancellcomp-backup-${currentBackup.exportedAt.slice(0, 10)}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({
        type: "success",
        text: `${documentCount(currentBackup)} ${t("dokumen diekspor. Simpan file dengan aman di luar perangkat ini.")}`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `${t("Ekspor cadangan gagal.")} ${errorText(error)}` });
    } finally {
      setBusy(false);
    }
  }

  async function selectBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setBackup(null);
    setFileName("");
    setFeedback(null);
    if (!file || !db) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const validatedBackup = parseFirestoreBackup(parsed, getFirebaseConfig().projectId);
      setBackup(validatedBackup);
      setFileName(file.name);
      setFeedback({
        type: "success",
        text: `${t("Cadangan valid berisi")} ${documentCount(validatedBackup)} ${t("dokumen.")}`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `${t("File cadangan tidak dapat digunakan.")} ${errorText(error)}` });
    } finally {
      event.target.value = "";
    }
  }

  async function restoreBackup() {
    if (!db || !backup) return;
    const accepted = window.confirm(
      `${t("Pemulihan hanya menambahkan dokumen yang ID-nya belum ada. Dokumen yang sudah ada tidak ditimpa atau dihapus. Lanjutkan?")}\n\n${fileName}`
    );
    if (!accepted) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await restoreMissingFirestoreDocuments(db, backup, actorUid);
      setFeedback({
        type: "success",
        text: `${t("Pemulihan selesai.")} ${result.restored} ${t("dokumen dipulihkan;")} ${result.skipped} ${t("dokumen yang sudah ada dilewati.")}`
      });
      setBackup(null);
      setFileName("");
    } catch (error) {
      setFeedback({
        type: "error",
        text: `${t("Pemulihan berhenti.")} ${errorText(error)} ${t("Sebagian batch mungkin sudah tersimpan; impor ulang file yang sama aman karena dokumen yang ada akan dilewati.")}`
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> {t("KEAMANAN DATA")}</div>
          <h1>{t("Cadangan data")}<span className="brand-accent">.</span></h1>
          <p className="muted">{t("Ekspor dan pulihkan dokumen Firebase secara manual dari perangkat owner.")}</p>
        </div>
        <span className="count-pill"><FileJson size={14} /> {t("Proyek")}: {db ? getFirebaseConfig().projectId : "—"}</span>
      </section>

      <div className="inline-notice" role="note">
        <AlertCircle size={17} />
        <span>{t("Cadangan JSON berisi data karyawan dan pelanggan tanpa enkripsi. Simpan pada media pribadi yang terlindungi. Ekspor membaca koleksi secara berurutan dan bukan snapshot atomik; perubahan saat ekspor dapat membuat data antar-koleksi tidak sepenuhnya serentak. Backup tidak mencakup akun Firebase Auth atau file Cloudinary. Firebase Spark tidak menjalankan backup terjadwal; ekspor harus dilakukan dan disimpan owner secara berkala.")}</span>
      </div>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <section className="form-panel glass-panel">
        <div className="form-panel-heading">
          <span className="form-heading-icon"><Download size={19} /></span>
          <div><h2>{t("Ekspor semua data")}</h2><p className="muted">{t("Membuat file lokal dari profil, presensi, tugas, transaksi, stok, servis, order, faktur, dan log aktivitas.")}</p></div>
        </div>
        <div className="form-actions">
          <span className="form-security-note">{t("Ekspor membaca data Firestore dan menggunakan kuota baca proyek.")}</span>
          <button type="button" className="primary-button" disabled={busy || !db} onClick={() => void exportBackup()}>
            {busy ? <LoaderCircle size={16} className="button-spinner" /> : <Download size={16} />}
            {busy ? t("Memproses...") : t("Unduh cadangan JSON")}
          </button>
        </div>
      </section>

      <section className="form-panel glass-panel">
        <div className="form-panel-heading">
          <span className="form-heading-icon"><Upload size={19} /></span>
          <div><h2>{t("Pulihkan data yang hilang")}</h2><p className="muted">{t("Hanya dokumen yang belum ada di Firestore yang ditambahkan. Dokumen aktif tidak akan ditimpa.")}</p></div>
        </div>
        <input ref={fileInputRef} className="visually-hidden" type="file" accept=".json,application/json" onChange={(event) => void selectBackup(event)} />
        <div className="form-actions">
          <span className="form-security-note">{backup ? `${fileName} · ${documentCount(backup)} ${t("dokumen")}` : t("Cadangan hanya dapat dipulihkan ke proyek Firebase asal.")}</span>
          <div className="inline-actions">
            <button type="button" className="secondary-button" disabled={busy} onClick={() => fileInputRef.current?.click()}>
              <Upload size={16} /> {t("Pilih file cadangan")}
            </button>
            {backup && (
              <button type="button" className="primary-button" disabled={busy} onClick={() => void restoreBackup()}>
                {busy ? <LoaderCircle size={16} className="button-spinner" /> : <Check size={16} />}
                {t("Pulihkan dokumen yang hilang")}
              </button>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
