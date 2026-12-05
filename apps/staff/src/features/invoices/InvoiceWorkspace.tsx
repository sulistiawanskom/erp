import { useCallback, useEffect, useRef, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { AlertCircle, LoaderCircle, ReceiptText } from "lucide-react";
import { db, useLanguage } from "@wawancellcomp/shared";
import {
  deleteInvoiceRecord,
  importMissingInvoiceRecord,
  normalizeInvoiceRecord,
  saveInvoiceRecord,
  type InvoiceRecord
} from "./invoiceStore";
import "./invoice-workspace.css";

const LEGACY_MIGRATION_KEY = "wawancellcomp_invoice_firestore_migration_v1";

interface InvoiceWorkspaceProps {
  actorUid: string;
  onReturn: () => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sortInvoices(invoices: InvoiceRecord[]): InvoiceRecord[] {
  return [...invoices].sort((a, b) => b.date.localeCompare(a.date) || b.invoiceNo.localeCompare(a.invoiceNo));
}

function mergeInvoices(current: InvoiceRecord[], incoming: InvoiceRecord[]): InvoiceRecord[] {
  const byInvoiceNumber = new Map(current.map((invoice) => [invoice.invoiceNo, invoice]));
  incoming.forEach((invoice) => byInvoiceNumber.set(invoice.invoiceNo, invoice));
  return sortInvoices(Array.from(byInvoiceNumber.values()));
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function InvoiceWorkspace({ actorUid, onReturn }: InvoiceWorkspaceProps) {
  const { t } = useLanguage();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const invoicesRef = useRef<InvoiceRecord[]>([]);
  const initializationStartedRef = useRef(false);
  const initialCreatedCountRef = useRef(0);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [legacyInvoices, setLegacyInvoices] = useState<unknown[]>([]);
  const [firestoreReady, setFirestoreReady] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const [appReady, setAppReady] = useState(false);
  const [loadError, setLoadError] = useState("");

  const updateInvoices = useCallback((next: InvoiceRecord[]) => {
    const sorted = sortInvoices(next);
    invoicesRef.current = sorted;
    setInvoices(sorted);
  }, []);

  const postToInvoiceApp = useCallback((message: Record<string, unknown>) => {
    iframeRef.current?.contentWindow?.postMessage(
      { source: "wawancellcomp-host", ...message },
      window.location.origin
    );
  }, []);

  useEffect(() => {
    if (!db) {
      setLoadError("Firebase belum dikonfigurasi. Periksa file .env.local.");
      return;
    }

    return onSnapshot(collection(db, "invoices"), (snapshot) => {
      const loadedInvoices = snapshot.docs
        .map((invoiceDocument) => normalizeInvoiceRecord(invoiceDocument.data()))
        .filter((invoice): invoice is InvoiceRecord => invoice !== null);
      updateInvoices(loadedInvoices);
      setFirestoreReady(true);
      setLoadError(
        loadedInvoices.length === snapshot.size
          ? ""
          : "Sebagian data faktur di Firestore memiliki format yang tidak valid."
      );
    }, (error) => {
      setLoadError(`Gagal memuat faktur dari Firestore: ${error.message}`);
    });
  }, [updateInvoices]);

  useEffect(() => {
    if (!frameReady || !firestoreReady || initializationStartedRef.current) return;
    initializationStartedRef.current = true;

    const initializeInvoiceData = async () => {
      try {
        if (localStorage.getItem(LEGACY_MIGRATION_KEY) !== "true") {
          const validLocalInvoices = legacyInvoices
            .map((invoice) => normalizeInvoiceRecord(invoice))
            .filter((invoice): invoice is InvoiceRecord => invoice !== null);
          const migrated = await Promise.all(
            validLocalInvoices.map(async (invoice) => ({
              invoice,
              created: await importMissingInvoiceRecord(invoice, actorUid)
            }))
          );
          const createdInvoices = migrated
            .filter((item) => item.created)
            .map((item) => item.invoice);

          if (createdInvoices.length > 0) {
            initialCreatedCountRef.current = createdInvoices.length;
            updateInvoices(mergeInvoices(invoicesRef.current, createdInvoices));
          }
          localStorage.setItem(LEGACY_MIGRATION_KEY, "true");
        }
        setAppReady(true);
      } catch (error) {
        setLoadError(`Gagal menyiapkan penyimpanan faktur: ${errorText(error)}`);
      }
    };

    void initializeInvoiceData();
  }, [actorUid, firestoreReady, frameReady, legacyInvoices, updateInvoices]);

  useEffect(() => {
    if (!frameReady || !appReady) return;
    postToInvoiceApp({
      type: "state",
      invoices,
      createdCount: initialCreatedCountRef.current
    });
    initialCreatedCountRef.current = 0;
  }, [appReady, frameReady, invoices, postToInvoiceApp]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent<unknown>) => {
      if (
        event.origin !== window.location.origin
        || event.source !== iframeRef.current?.contentWindow
        || !isRecord(event.data)
        || event.data.source !== "wawancellcomp-invoice"
      ) return;

      const message = event.data;
      if (message.type === "ready") {
        setFrameReady(true);
        setLegacyInvoices(Array.isArray(message.legacyInvoices) ? message.legacyInvoices : []);
        return;
      }
      if (message.type === "navigate-dashboard") {
        onReturn();
        return;
      }
      if (message.type !== "request" || typeof message.requestId !== "string") return;

      const respond = (result: Record<string, unknown>) => {
        postToInvoiceApp({ type: "result", requestId: message.requestId, ...result });
      };

      const processRequest = async () => {
        if (!appReady) throw new Error("Data faktur belum selesai dimuat.");

        if (message.action === "save") {
          const invoice = normalizeInvoiceRecord(message.invoice);
          if (!invoice) throw new Error("Data faktur tidak lengkap atau tidak valid.");
          const created = await saveInvoiceRecord(invoice, actorUid);
          const next = mergeInvoices(invoicesRef.current, [invoice]);
          updateInvoices(next);
          respond({ ok: true, invoice, invoices: next, createdCount: created ? 1 : 0 });
          return;
        }

        if (message.action === "delete") {
          if (typeof message.invoiceNo !== "string" || !message.invoiceNo.trim()) {
            throw new Error("Nomor faktur tidak valid.");
          }
          await deleteInvoiceRecord(message.invoiceNo);
          const next = invoicesRef.current.filter((invoice) => invoice.invoiceNo !== message.invoiceNo);
          updateInvoices(next);
          respond({ ok: true, invoices: next, createdCount: 0 });
          return;
        }

        if (message.action === "import") {
          if (!Array.isArray(message.invoices)) throw new Error("File cadangan tidak berisi daftar faktur.");
          const imported = new Map<string, InvoiceRecord>();
          for (const rawInvoice of message.invoices) {
            const invoice = normalizeInvoiceRecord(rawInvoice);
            if (!invoice) throw new Error("File cadangan berisi data faktur yang tidak valid.");
            imported.set(invoice.invoiceNo, invoice);
          }

          const records = Array.from(imported.values());
          const results = await Promise.all(records.map((invoice) => saveInvoiceRecord(invoice, actorUid)));
          const next = mergeInvoices(invoicesRef.current, records);
          updateInvoices(next);
          respond({
            ok: true,
            invoices: next,
            createdCount: results.filter(Boolean).length,
            importedCount: records.length
          });
          return;
        }

        throw new Error("Aksi faktur tidak dikenali.");
      };

      void processRequest().catch((error: unknown) => {
        respond({ ok: false, error: errorText(error) });
      });
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [actorUid, appReady, onReturn, postToInvoiceApp, updateInvoices]);

  return (
    <section className="invoice-workspace">
      <header className="invoice-workspace-heading glass-panel">
        <span className="quick-icon"><ReceiptText size={19} /></span>
        <div>
          <h1>{t("Faktur")}</h1>
          <p className="muted">{t("Buat, cetak, dan lihat riwayat faktur")}</p>
        </div>
      </header>
      <div className="invoice-workspace-frame-wrap">
        <iframe
          ref={iframeRef}
          className="invoice-workspace-frame"
          title={t("Aplikasi faktur Wawancellcomp")}
          src={`${import.meta.env.BASE_URL}invoice.html`}
        />
        {!appReady && (
          <div className="invoice-workspace-overlay" role="status">
            {loadError ? (
              <div className="invoice-workspace-error">
                <AlertCircle size={20} />
                <span>{loadError}</span>
              </div>
            ) : (
              <div className="invoice-workspace-loading">
                <LoaderCircle size={20} className="invoice-loading-icon" />
                <span>{t("Memuat faktur dari Firebase...")}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="invoice-workspace-note muted">{t("Faktur tersinkron melalui Firestore. Cadangan lokal otomatis dibuat saat faktur baru pertama kali ditambahkan setiap hari; JSON dapat diunduh atau diimpor sebagai cadangan.")}</p>
    </section>
  );
}
