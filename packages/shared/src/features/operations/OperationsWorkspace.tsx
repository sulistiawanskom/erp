import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  writeBatch
} from "firebase/firestore";
import {
  Archive,
  AlertCircle,
  Boxes,
  Check,
  CircleDollarSign,
  ClipboardPlus,
  History,
  PackageOpen,
  Plus,
  ShoppingBag,
  Smartphone,
  Wrench,
  X
} from "lucide-react";
import { errorMessage } from "../../auth/AuthProvider";
import { db } from "../../firebase";
import { getLocalDateKey } from "../attendance";
import { EMPTY_PERMISSIONS, type StaffPermissions } from "../../types";
import { appendAuditEventToBatch } from "./audit";
import { OperationsBackup } from "./OperationsBackup";
import { OperationsAuditLog } from "./OperationsAuditLog";
import {
  createCustomerOrder,
  markCustomerOrderPickedUp,
  recordCustomerOrderPayment,
  recordManualCashEntry,
  recordServicePayment,
  receiveSupplierPurchase
} from "./transactions";
import { RupiahInput } from "../../ui/RupiahInput";
import { useLanguage } from "../../i18n/LanguageProvider";
import {
  getAllowedOperationModules,
  OPERATION_MODULES,
  type CashEntry,
  type CustomerOrder,
  type CustomerOrderStatus,
  type InventoryProduct,
  type OperationModuleId,
  type PurchaseOrderItem,
  type ServiceStatus,
  type ServiceTicket,
  type SupplierPurchase
} from "./types";

interface OperationsWorkspaceProps {
  actorUid: string;
  actorName: string;
  owner?: boolean;
  permissions?: StaffPermissions;
  selectedModule?: OperationModuleId;
}

type Feedback = { type: "error" | "success"; text: string };

function actionId(): string {
  return crypto.randomUUID();
}

function readInventory(id: string, value: Record<string, unknown>): InventoryProduct | null {
  if (typeof value.name !== "string" || typeof value.quantity !== "number") return null;
  return {
    id,
    name: value.name,
    sku: typeof value.sku === "string" ? value.sku : "",
    purchasePrice: typeof value.purchasePrice === "number" ? value.purchasePrice : 0,
    salePrice: typeof value.salePrice === "number" ? value.salePrice : 0,
    quantity: value.quantity
  };
}

function readCashEntry(id: string, value: Record<string, unknown>): CashEntry | null {
  if ((value.direction !== "income" && value.direction !== "expense") || typeof value.amount !== "number") return null;
  return {
    id,
    direction: value.direction,
    category: typeof value.category === "string" ? value.category : "Lainnya",
    amount: value.amount,
    description: typeof value.description === "string" ? value.description : "",
    date: typeof value.date === "string" ? value.date : "",
    sourceType: value.sourceType === "service" || value.sourceType === "customerOrder" || value.sourceType === "purchaseOrder"
      ? value.sourceType
      : "manual",
    sourceId: typeof value.sourceId === "string" ? value.sourceId : "",
    createdBy: typeof value.createdBy === "string" ? value.createdBy : ""
  };
}

function readService(id: string, value: Record<string, unknown>): ServiceTicket | null {
  if (typeof value.customerName !== "string" || typeof value.device !== "string") return null;
  return {
    id,
    customerName: value.customerName,
    customerPhone: typeof value.customerPhone === "string" ? value.customerPhone : "",
    device: value.device,
    complaint: typeof value.complaint === "string" ? value.complaint : "",
    status: value.status === "working" || value.status === "completed" || value.status === "collected" ? value.status : "queued",
    totalCost: typeof value.totalCost === "number" ? value.totalCost : 0,
    paidAmount: typeof value.paidAmount === "number" ? value.paidAmount : 0,
    createdAt: value.createdAt
  };
}

function readCustomerOrder(id: string, value: Record<string, unknown>): CustomerOrder | null {
  if (typeof value.customerName !== "string" || typeof value.productName !== "string") return null;
  return {
    id,
    customerName: value.customerName,
    customerPhone: typeof value.customerPhone === "string" ? value.customerPhone : "",
    productName: value.productName,
    quantity: typeof value.quantity === "number" ? value.quantity : 0,
    unitPrice: typeof value.unitPrice === "number" ? value.unitPrice : 0,
    totalPrice: typeof value.totalPrice === "number" ? value.totalPrice : 0,
    paidAmount: typeof value.paidAmount === "number" ? value.paidAmount : 0,
    stockMode: value.stockMode === "inventory" ? "inventory" : "specialOrder",
    inventoryId: typeof value.inventoryId === "string" ? value.inventoryId : null,
    status: value.status === "ordered" || value.status === "ready" || value.status === "picked_up" || value.status === "cancelled"
      ? value.status
      : "pending",
    stockDeducted: value.stockDeducted === true,
    createdAt: value.createdAt
  };
}

function readPurchase(id: string, value: Record<string, unknown>): SupplierPurchase | null {
  if (typeof value.supplierName !== "string" || !Array.isArray(value.items)) return null;
  return {
    id,
    supplierName: value.supplierName,
    items: value.items as PurchaseOrderItem[],
    totalCost: typeof value.totalCost === "number" ? value.totalCost : 0,
    status: value.status === "received" || value.status === "cancelled" ? value.status : "ordered",
    receivedEntryId: typeof value.receivedEntryId === "string" ? value.receivedEntryId : undefined,
    createdAt: value.createdAt
  };
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);
}

const serviceStatusLabel: Record<ServiceStatus, string> = {
  queued: "Antre",
  working: "Dikerjakan",
  completed: "Selesai",
  collected: "Diambil"
};
const orderStatusLabel: Record<CustomerOrderStatus, string> = {
  pending: "Menunggu",
  ordered: "Dipesan",
  ready: "Siap diambil",
  picked_up: "Diambil",
  cancelled: "Dibatalkan"
};

const moduleIcons = {
  cash: CircleDollarSign,
  inventory: Boxes,
  services: Wrench,
  customerOrders: ShoppingBag,
  purchaseOrders: PackageOpen,
  activity: History,
  backup: Archive
} satisfies Record<OperationModuleId, typeof CircleDollarSign>;

export function OperationsWorkspace({
  actorUid,
  actorName,
  owner = false,
  permissions,
  selectedModule
}: OperationsWorkspaceProps) {
  const { t } = useLanguage();
  const allowedModules = useMemo(
    () => owner ? OPERATION_MODULES.map((module) => module.id) : getAllowedOperationModules(permissions ?? EMPTY_PERMISSIONS),
    [owner, permissions]
  );
  const [activeModule, setActiveModule] = useState<OperationModuleId>(selectedModule ?? allowedModules[0] ?? "cash");
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [cashEntries, setCashEntries] = useState<CashEntry[]>([]);
  const [cashBalance, setCashBalance] = useState<number | null>(null);
  const [services, setServices] = useState<ServiceTicket[]>([]);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrder[]>([]);
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const canViewCash = owner || permissions?.viewCash === true;
  const canInputCash = owner || permissions?.inputCash === true;
  const canReadInventory = owner || permissions?.manageStock === true || permissions?.manageOrders === true || permissions?.managePurchases === true;
  const todayEntries = cashEntries.filter((entry) => entry.date === getLocalDateKey());
  const todayIncome = todayEntries.filter((entry) => entry.direction === "income").reduce((sum, entry) => sum + entry.amount, 0);
  const todayExpense = todayEntries.filter((entry) => entry.direction === "expense").reduce((sum, entry) => sum + entry.amount, 0);

  useEffect(() => {
    if (selectedModule) setActiveModule(selectedModule);
    else if (!allowedModules.includes(activeModule)) setActiveModule(allowedModules[0] ?? "cash");
  }, [selectedModule, allowedModules.join("|")]);

  useEffect(() => {
    if (!db) return;
    const subscriptions: Array<() => void> = [];
    if (canReadInventory) {
      subscriptions.push(onSnapshot(collection(db, "inventory"), (snapshot) => {
        setProducts(snapshot.docs
          .map((item) => readInventory(item.id, item.data()))
          .filter((item): item is InventoryProduct => item !== null)
          .sort((a, b) => a.name.localeCompare(b.name)));
      }, (error) => setFeedback({ type: "error", text: error.message })));
    }
    if (canViewCash) {
      subscriptions.push(onSnapshot(collection(db, "cashEntries"), (snapshot) => {
        setCashEntries(snapshot.docs
          .map((entry) => readCashEntry(entry.id, entry.data()))
          .filter((entry): entry is CashEntry => entry !== null)
          .sort((a, b) => b.date.localeCompare(a.date)));
      }, (error) => setFeedback({ type: "error", text: error.message })));
      subscriptions.push(onSnapshot(doc(db, "cashSummary", "main"), (snapshot) => {
        const balance = snapshot.data()?.balance;
        setCashBalance(typeof balance === "number" ? balance : 0);
      }, (error) => setFeedback({ type: "error", text: error.message })));
    }
    if (owner || permissions?.manageServices) {
      subscriptions.push(onSnapshot(collection(db, "services"), (snapshot) => {
        setServices(snapshot.docs
          .map((item) => readService(item.id, item.data()))
          .filter((item): item is ServiceTicket => item !== null)
          .sort((a, b) => b.id.localeCompare(a.id)));
      }, (error) => setFeedback({ type: "error", text: error.message })));
    }
    if (owner || permissions?.manageOrders) {
      subscriptions.push(onSnapshot(collection(db, "customerOrders"), (snapshot) => {
        setCustomerOrders(snapshot.docs
          .map((item) => readCustomerOrder(item.id, item.data()))
          .filter((item): item is CustomerOrder => item !== null)
          .sort((a, b) => b.id.localeCompare(a.id)));
      }, (error) => setFeedback({ type: "error", text: error.message })));
    }
    if (owner || permissions?.managePurchases) {
      subscriptions.push(onSnapshot(collection(db, "purchaseOrders"), (snapshot) => {
        setPurchases(snapshot.docs
          .map((item) => readPurchase(item.id, item.data()))
          .filter((item): item is SupplierPurchase => item !== null)
          .sort((a, b) => b.id.localeCompare(a.id)));
      }, (error) => setFeedback({ type: "error", text: error.message })));
    }
    return () => subscriptions.forEach((unsubscribe) => unsubscribe());
  }, [actorUid, owner, canReadInventory, canViewCash, permissions]);

  if (!db) {
    return <div className="inline-notice"><AlertCircle size={16} /> {t("Firebase belum dikonfigurasi. Isi konfigurasi di")} <code>.env.local</code>.</div>;
  }

  return (
    <div className="page-stack">
      <span className="muted operation-actor">{t("Operasional")} · {actorName}</span>
      {!selectedModule && (
        <div className="operation-tabs" role="tablist" aria-label={t("Modul operasional")}>
          {allowedModules.map((module) => {
            const Icon = moduleIcons[module];
            const label = t(OPERATION_MODULES.find((item) => item.id === module)?.label ?? module);
            return (
              <button
                type="button"
                role="tab"
                aria-selected={activeModule === module}
                className={`operation-tab ${activeModule === module ? "operation-tab-active" : ""}`}
                key={module}
                onClick={() => setActiveModule(module)}
              >
                <Icon size={16} />{label}
              </button>
            );
          })}
        </div>
      )}
      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
          <button className="feedback-close" aria-label={t("Tutup pesan")} onClick={() => setFeedback(null)}><X size={16} /></button>
        </div>
      )}
      {activeModule === "cash" && (
        <CashModule
          actorUid={actorUid}
          canInput={canInputCash}
          canView={canViewCash}
          balance={cashBalance}
          income={todayIncome}
          expense={todayExpense}
          entries={cashEntries}
          onFeedback={setFeedback}
        />
      )}
      {activeModule === "inventory" && (
        <InventoryModule actorUid={actorUid} products={products} onFeedback={setFeedback} />
      )}
      {activeModule === "services" && (
        <ServicesModule actorUid={actorUid} services={services} onFeedback={setFeedback} />
      )}
      {activeModule === "customerOrders" && (
        <CustomerOrdersModule actorUid={actorUid} products={products} orders={customerOrders} onFeedback={setFeedback} />
      )}
      {activeModule === "purchaseOrders" && (
        <PurchasesModule actorUid={actorUid} products={products} purchases={purchases} onFeedback={setFeedback} />
      )}
      {owner && activeModule === "activity" && <OperationsAuditLog />}
      {owner && activeModule === "backup" && <OperationsBackup actorUid={actorUid} />}
    </div>
  );
}

interface ModuleProps {
  onFeedback: (feedback: Feedback | null) => void;
}

function CashModule({
  actorUid, canInput, canView, balance, income, expense, entries, onFeedback
}: ModuleProps & {
  actorUid: string;
  canInput: boolean;
  canView: boolean;
  balance: number | null;
  income: number;
  expense: number;
  entries: CashEntry[];
}) {
  const { t } = useLanguage();
  const [direction, setDirection] = useState<"income" | "expense">("income");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onFeedback(null);
    setSaving(true);
    try {
      const numericAmount = Number(amount);
      await recordManualCashEntry(db!, {
        entryId: actionId(),
        actorUid,
        direction,
        category: category.trim(),
        amount: numericAmount,
        description: description.trim(),
        sourceType: "manual",
        sourceId: "manual"
      });
      setCategory("");
      setAmount("");
      setDescription("");
      onFeedback({ type: "success", text: "Transaksi berhasil dicatat ke laporan kas." });
    } catch (error) {
      onFeedback({ type: "error", text: `Transaksi gagal disimpan. ${errorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="page-heading">
        <div><div className="eyebrow"><span className="status-dot" /> {t("KEUANGAN HARIAN")}</div><h1>{t("Laporan kas")}<span className="brand-accent">.</span></h1><p className="muted">{t("Pemasukan, pengeluaran, saldo, dan omzet harian.")}</p></div>
      </section>
      {canView ? (
        <div className="operation-stat-grid">
          <article className="operation-stat glass-panel"><span>{t("Saldo saat ini")}</span><strong>{formatRupiah(balance ?? 0)}</strong></article>
          <article className="operation-stat glass-panel"><span>{t("Pemasukan hari ini")}</span><strong className="text-income">{formatRupiah(income)}</strong></article>
          <article className="operation-stat glass-panel"><span>{t("Pengeluaran hari ini")}</span><strong className="text-expense">{formatRupiah(expense)}</strong></article>
        </div>
      ) : (
        <div className="inline-notice"><CircleDollarSign size={16} /> {t("Izin Anda hanya mengizinkan pencatatan transaksi; saldo dan laporan tidak ditampilkan.")}</div>
      )}
      {canInput && (
        <section className="form-panel glass-panel">
          <div className="form-panel-heading"><span className="form-heading-icon"><ClipboardPlus size={19} /></span><div><h2>{t("Catat transaksi manual")}</h2><p className="muted">{t("Saldo diperbarui bersama ledger kas secara atomik.")}</p></div></div>
          <form onSubmit={(event) => void submit(event)}>
            <div className="form-grid">
              <div className="form-field"><label className="field-label" htmlFor="cash-direction">{t("Jenis transaksi")}</label><select id="cash-direction" className="text-input select-input" value={direction} onChange={(event) => setDirection(event.target.value as "income" | "expense")}><option value="income">{t("Uang masuk")}</option><option value="expense">{t("Uang keluar")}</option></select></div>
              <div className="form-field"><label className="field-label" htmlFor="cash-category">{t("Kategori")}</label><input id="cash-category" className="text-input" value={category} onChange={(event) => setCategory(event.target.value)} maxLength={60} placeholder={t("Contoh: Penjualan")} required /></div>
              <div className="form-field"><label className="field-label" htmlFor="cash-amount">{t("Nominal (Rp)")}</label><RupiahInput id="cash-amount" value={amount} onValueChange={setAmount} required /></div>
              <div className="form-field"><label className="field-label" htmlFor="cash-description">{t("Catatan")}</label><input id="cash-description" className="text-input" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={250} placeholder={t("Keterangan transaksi")} required /></div>
            </div>
            <div className="form-actions"><span className="form-security-note">{t("Tanggal mengikuti zona waktu perangkat")} ({getLocalDateKey()}).</span><button className="primary-button" disabled={saving}>{saving ? <span className="button-spinner" /> : <Plus size={16} />}{saving ? t("Menyimpan...") : t("Catat transaksi")}</button></div>
          </form>
        </section>
      )}
      {canView && (
        <section className="employee-section">
          <div className="section-title-row"><div><h2>{t("Riwayat transaksi")}</h2><p className="muted">{t("Omzet harian adalah total transaksi pemasukan pada hari ini.")}</p></div><span className="count-pill">{entries.length} {t("transaksi")}</span></div>
          {entries.length === 0 ? <EmptyOperations title="Belum ada transaksi kas" /> : (
            <div className="operation-list">
              {entries.slice(0, 100).map((entry) => (
                <article className="operation-row glass-panel" key={entry.id}>
                  <div className={`operation-row-icon ${entry.direction === "income" ? "icon-income" : "icon-expense"}`}><CircleDollarSign size={18} /></div>
                  <div className="operation-row-copy"><strong>{entry.category}</strong><span>{entry.description} · {entry.date}</span></div>
                  <strong className={entry.direction === "income" ? "text-income" : "text-expense"}>{entry.direction === "income" ? "+" : "−"}{formatRupiah(entry.amount)}</strong>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}

function InventoryModule({ actorUid, products, onFeedback }: ModuleProps & {
  actorUid: string;
  products: InventoryProduct[];
}) {
  const { t } = useLanguage();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [saving, setSaving] = useState(false);

  function startEdit(product: InventoryProduct) {
    setEditingId(product.id);
    setName(product.name);
    setSku(product.sku);
    setPurchasePrice(String(product.purchasePrice));
    setSalePrice(String(product.salePrice));
    setQuantity(String(product.quantity));
  }

  function reset() {
    setEditingId(null);
    setName("");
    setSku("");
    setPurchasePrice("");
    setSalePrice("");
    setQuantity("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onFeedback(null);
    setSaving(true);
    try {
      const product = {
        name: name.trim(),
        sku: sku.trim(),
        purchasePrice: Number(purchasePrice),
        salePrice: Number(salePrice),
        quantity: Number(quantity),
        updatedAt: serverTimestamp()
      };
      const batch = writeBatch(db!);
      const inventoryRef = editingId
        ? doc(db!, "inventory", editingId)
        : doc(collection(db!, "inventory"));
      if (editingId) {
        batch.update(inventoryRef, product);
      } else {
        batch.set(inventoryRef, { ...product, createdAt: serverTimestamp() });
      }
      appendAuditEventToBatch(batch, db!, {
        actorUid,
        action: editingId ? "updated" : "created",
        entity: "inventory",
        entityId: inventoryRef.id
      });
      await batch.commit();
      reset();
      onFeedback({ type: "success", text: editingId ? "Data barang berhasil diperbarui." : "Barang berhasil ditambahkan." });
    } catch (error) {
      onFeedback({ type: "error", text: `Barang gagal disimpan. ${errorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <section className="page-heading"><div><div className="eyebrow"><span className="status-dot" /> {t("INVENTARIS")}</div><h1>{t("Stok barang")}<span className="brand-accent">.</span></h1><p className="muted">{t("Pantau harga beli/jual dan ketersediaan barang.")}</p></div><span className="count-pill"><Boxes size={14} /> {products.length} {t("barang")}</span></section>
      <section className="form-panel glass-panel">
        <div className="form-panel-heading"><span className="form-heading-icon"><Boxes size={19} /></span><div><h2>{t(editingId ? "Ubah data barang" : "Tambah barang")}</h2><p className="muted">{t("Stok juga diperbarui otomatis saat order belanja diterima dan order pelanggan diserahkan.")}</p></div></div>
        <form onSubmit={(event) => void submit(event)}><div className="form-grid">
          <div className="form-field"><label className="field-label" htmlFor="inventory-name">{t("Nama barang")}</label><input id="inventory-name" className="text-input" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="inventory-sku">{t("SKU / kode")}</label><input id="inventory-sku" className="text-input" value={sku} onChange={(event) => setSku(event.target.value)} maxLength={80} /></div>
          <div className="form-field"><label className="field-label" htmlFor="inventory-buy">{t("Harga beli (Rp)")}</label><RupiahInput id="inventory-buy" value={purchasePrice} onValueChange={setPurchasePrice} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="inventory-sell">{t("Harga jual (Rp)")}</label><RupiahInput id="inventory-sell" value={salePrice} onValueChange={setSalePrice} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="inventory-quantity">{t("Jumlah stok")}</label><input id="inventory-quantity" className="text-input" type="number" min="0" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></div>
        </div><div className="form-actions">{editingId && <button className="secondary-button" type="button" onClick={reset}>{t("Batal ubah")}</button>}<span className="form-security-note">{t("Badge stok menipis muncul otomatis pada stok ≤ 2.")}</span><button className="primary-button" disabled={saving}>{saving ? <span className="button-spinner" /> : <Plus size={16} />}{saving ? t("Menyimpan...") : editingId ? t("Simpan perubahan") : t("Tambah barang")}</button></div></form>
      </section>
      <section className="employee-section"><div className="section-title-row"><div><h2>{t("Daftar stok")}</h2><p className="muted">{t("Barang stok menipis membutuhkan tindak lanjut.")}</p></div></div>
        {products.length === 0 ? <EmptyOperations title="Belum ada barang" /> : <div className="operation-list">{products.map((product) => (
          <article className="operation-row glass-panel" key={product.id}>
            <div className="operation-row-icon"><Boxes size={18} /></div>
            <div className="operation-row-copy"><strong>{product.name}</strong><span>{product.sku || "Tanpa SKU"} · Beli {formatRupiah(product.purchasePrice)} · Jual {formatRupiah(product.salePrice)}</span></div>
            <span className={`stock-badge ${product.quantity <= 2 ? "stock-low" : ""}`}>{product.quantity} unit{product.quantity <= 2 ? " · Menipis" : ""}</span>
            <button type="button" className="secondary-button compact-button" onClick={() => startEdit(product)}>Ubah</button>
          </article>
        ))}</div>}
      </section>
    </>
  );
}

function ServicesModule({ actorUid, services, onFeedback }: ModuleProps & {
  actorUid: string;
  services: ServiceTicket[];
}) {
  const { t } = useLanguage();
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [device, setDevice] = useState("");
  const [complaint, setComplaint] = useState("");
  const [totalCost, setTotalCost] = useState("");
  const [payments, setPayments] = useState<Record<string, string>>({});
  const [paymentIds, setPaymentIds] = useState<Record<string, string>>({});
  const [processingPayment, setProcessingPayment] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function createService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onFeedback(null);
    try {
      const batch = writeBatch(db!);
      const serviceRef = doc(collection(db!, "services"));
      batch.set(serviceRef, {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        device: device.trim(),
        complaint: complaint.trim(),
        status: "queued",
        totalCost: Number(totalCost),
        paidAmount: 0,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      appendAuditEventToBatch(batch, db!, {
        actorUid,
        action: "created",
        entity: "service",
        entityId: serviceRef.id
      });
      await batch.commit();
      setCustomerName("");
      setCustomerPhone("");
      setDevice("");
      setComplaint("");
      setTotalCost("");
      onFeedback({ type: "success", text: "Catatan servis berhasil dibuat." });
    } catch (error) {
      onFeedback({ type: "error", text: `Catatan servis gagal dibuat. ${errorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(service: ServiceTicket, status: ServiceStatus) {
    try {
      const batch = writeBatch(db!);
      batch.update(doc(db!, "services", service.id), { status, updatedAt: serverTimestamp() });
      appendAuditEventToBatch(batch, db!, {
        actorUid,
        action: "status_changed",
        entity: "service",
        entityId: service.id
      });
      await batch.commit();
      onFeedback({ type: "success", text: `Status servis ${service.device} diperbarui menjadi ${serviceStatusLabel[status]}.` });
    } catch (error) {
      onFeedback({ type: "error", text: `Status servis gagal diperbarui. ${errorMessage(error)}` });
    }
  }

  async function pay(service: ServiceTicket) {
    const amount = Number(payments[service.id]);
    const paymentId = paymentIds[service.id] ?? actionId();
    setPaymentIds((current) => ({ ...current, [service.id]: paymentId }));
    setProcessingPayment(service.id);
    try {
      await recordServicePayment(db!, service.id, {
        actorUid,
        paymentId,
        amount,
        description: `Pembayaran servis · ${service.device} (${service.customerName})`
      });
      setPayments((current) => ({ ...current, [service.id]: "" }));
      setPaymentIds((current) => {
        const next = { ...current };
        delete next[service.id];
        return next;
      });
      onFeedback({ type: "success", text: "Pembayaran servis masuk ke kas dan tagihan diperbarui." });
    } catch (error) {
      onFeedback({ type: "error", text: `Pembayaran servis gagal dicatat. ${errorMessage(error)}` });
    } finally {
      setProcessingPayment(null);
    }
  }

  return (
    <>
      <section className="page-heading"><div><div className="eyebrow"><span className="status-dot" /> {t("MEJA SERVIS")}</div><h1>{t("Catatan servis")}<span className="brand-accent">.</span></h1><p className="muted">{t("Kelola antrean servis, biaya, status, dan pembayaran.")}</p></div><span className="count-pill"><Wrench size={14} /> {services.length} {t("servis")}</span></section>
      <section className="form-panel glass-panel"><div className="form-panel-heading"><span className="form-heading-icon"><Wrench size={19} /></span><div><h2>Servis baru</h2><p className="muted">Pembayaran dapat dicatat saat status servis Selesai atau Diambil.</p></div></div>
        <form onSubmit={(event) => void createService(event)}><div className="form-grid">
          <div className="form-field"><label className="field-label" htmlFor="service-customer">Nama pelanggan</label><input id="service-customer" className="text-input" value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={100} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="service-phone">No. WhatsApp</label><input id="service-phone" className="text-input" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} maxLength={30} /></div>
          <div className="form-field"><label className="field-label" htmlFor="service-device">Perangkat</label><input id="service-device" className="text-input" value={device} onChange={(event) => setDevice(event.target.value)} maxLength={120} placeholder="Contoh: Samsung A54" required /></div>
          <div className="form-field"><label className="field-label" htmlFor="service-cost">Biaya servis (Rp)</label><RupiahInput id="service-cost" value={totalCost} onValueChange={setTotalCost} required /></div>
          <div className="form-field form-field-wide"><label className="field-label" htmlFor="service-complaint">Keluhan</label><textarea id="service-complaint" className="text-input text-area" rows={3} value={complaint} onChange={(event) => setComplaint(event.target.value)} maxLength={1000} required /></div>
        </div><div className="form-actions"><span className="form-security-note"><Smartphone size={14} /> Pembayaran dicatat sebagai kas masuk.</span><button className="primary-button" disabled={saving}>{saving ? <span className="button-spinner" /> : <Plus size={16} />}{saving ? "Menyimpan..." : "Tambah servis"}</button></div></form>
      </section>
      <section className="employee-section"><div className="section-title-row"><div><h2>Antrean servis</h2><p className="muted">Pilih status sesuai progres pekerjaan.</p></div></div>
        {services.length === 0 ? <EmptyOperations title="Belum ada catatan servis" /> : <div className="operation-list">{services.map((service) => (
          <article className="operation-card glass-panel" key={service.id}>
            <div className="operation-row"><div className="operation-row-icon"><Wrench size={18} /></div><div className="operation-row-copy"><strong>{service.device} · {service.customerName}</strong><span>{service.customerPhone || "Tanpa nomor"} · {service.complaint}</span></div><span className="task-status">{serviceStatusLabel[service.status]}</span></div>
            <div className="operation-card-footer"><span>Biaya {formatRupiah(service.totalCost)} · Dibayar {formatRupiah(service.paidAmount)}</span><div className="inline-actions">
              <select aria-label="Status servis" className="text-input select-input compact-select" value={service.status} onChange={(event) => void updateStatus(service, event.target.value as ServiceStatus)}>{Object.entries(serviceStatusLabel).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
              {(service.status === "completed" || service.status === "collected") && service.paidAmount < service.totalCost && <><RupiahInput className="compact-amount-input" aria-label="Nominal pembayaran servis" placeholder="Nominal" value={payments[service.id] ?? ""} disabled={processingPayment === service.id} onValueChange={(value) => {
                if (payments[service.id] !== value) setPaymentIds((current) => {
                  const next = { ...current };
                  delete next[service.id];
                  return next;
                });
                setPayments((current) => ({ ...current, [service.id]: value }));
              }} /><button className="primary-button compact-button" type="button" disabled={!payments[service.id] || processingPayment === service.id} onClick={() => void pay(service)}>{processingPayment === service.id ? "Menyimpan..." : "Catat bayar"}</button></>}
            </div></div>
          </article>
        ))}</div>}
      </section>
    </>
  );
}

function CustomerOrdersModule({ actorUid, products, orders, onFeedback }: ModuleProps & {
  actorUid: string;
  products: InventoryProduct[];
  orders: CustomerOrder[];
}) {
  const { t } = useLanguage();
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [productId, setProductId] = useState("");
  const [productName, setProductName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [downPayment, setDownPayment] = useState("0");
  const [stockMode, setStockMode] = useState<"inventory" | "specialOrder">("specialOrder");
  const [payments, setPayments] = useState<Record<string, string>>({});
  const [paymentIds, setPaymentIds] = useState<Record<string, string>>({});
  const [processingPayment, setProcessingPayment] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function selectProduct(id: string) {
    setProductId(id);
    const product = products.find((item) => item.id === id);
    if (product) {
      setProductName(product.name);
      setUnitPrice(String(product.salePrice));
      setStockMode("inventory");
    } else {
      setProductName("");
      setUnitPrice("");
      setStockMode("specialOrder");
    }
  }

  async function createOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onFeedback(null);
    try {
      await createCustomerOrder(db!, {
        id: actionId(),
        initialPaymentId: actionId(),
        actorUid,
        customerName,
        customerPhone,
        productName: productName || products.find((item) => item.id === productId)?.name || "Barang pesanan",
        quantity: Number(quantity),
        unitPrice: Number(unitPrice),
        stockMode,
        inventoryId: stockMode === "inventory" ? productId : null,
        downPayment: Number(downPayment)
      });
      setCustomerName("");
      setCustomerPhone("");
      setProductId("");
      setProductName("");
      setQuantity("1");
      setUnitPrice("");
      setDownPayment("0");
      setStockMode("specialOrder");
      onFeedback({ type: "success", text: "Order pesanan berhasil dibuat. DP otomatis tercatat sebagai kas masuk." });
    } catch (error) {
      onFeedback({ type: "error", text: `Order pesanan gagal dibuat. ${errorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  }

  async function updateOrderStatus(order: CustomerOrder, status: CustomerOrderStatus) {
    try {
      const batch = writeBatch(db!);
      batch.update(doc(db!, "customerOrders", order.id), { status, updatedAt: serverTimestamp() });
      appendAuditEventToBatch(batch, db!, {
        actorUid,
        action: "status_changed",
        entity: "customerOrder",
        entityId: order.id
      });
      await batch.commit();
      onFeedback({ type: "success", text: `Status order diperbarui menjadi ${orderStatusLabel[status]}.` });
    } catch (error) {
      onFeedback({ type: "error", text: `Status order gagal diperbarui. ${errorMessage(error)}` });
    }
  }

  async function payOrder(order: CustomerOrder) {
    const paymentId = paymentIds[order.id] ?? actionId();
    setPaymentIds((current) => ({ ...current, [order.id]: paymentId }));
    setProcessingPayment(order.id);
    try {
      await recordCustomerOrderPayment(db!, order.id, {
        actorUid,
        paymentId,
        amount: Number(payments[order.id]),
        description: `Pembayaran pesanan · ${order.productName} (${order.customerName})`
      });
      setPayments((current) => ({ ...current, [order.id]: "" }));
      setPaymentIds((current) => {
        const next = { ...current };
        delete next[order.id];
        return next;
      });
      onFeedback({ type: "success", text: "Pembayaran order masuk ke kas." });
    } catch (error) {
      onFeedback({ type: "error", text: `Pembayaran order gagal dicatat. ${errorMessage(error)}` });
    } finally {
      setProcessingPayment(null);
    }
  }

  async function handover(order: CustomerOrder) {
    try {
      await markCustomerOrderPickedUp(db!, order.id, actorUid);
      onFeedback({ type: "success", text: "Order diserahkan. Stok barang dikurangi satu kali bila diambil dari stok." });
    } catch (error) {
      onFeedback({ type: "error", text: `Order gagal diserahkan. ${errorMessage(error)}` });
    }
  }

  return (
    <>
      <section className="page-heading"><div><div className="eyebrow"><span className="status-dot" /> {t("ORDER PELANGGAN")}</div><h1>{t("Order pesanan")}<span className="brand-accent">.</span></h1><p className="muted">{t("Catat DP/cicilan dan serahkan barang saat siap.")}</p></div><span className="count-pill"><ShoppingBag size={14} /> {orders.length} {t("order")}</span></section>
      <section className="form-panel glass-panel"><div className="form-panel-heading"><span className="form-heading-icon"><ShoppingBag size={19} /></span><div><h2>Pesanan baru</h2><p className="muted">Setiap pembayaran masuk ke kas; stok berkurang satu kali saat barang diambil.</p></div></div>
        <form onSubmit={(event) => void createOrder(event)}><div className="form-grid">
          <div className="form-field"><label className="field-label" htmlFor="order-customer">Nama pelanggan</label><input id="order-customer" className="text-input" value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={100} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="order-phone">No. WhatsApp</label><input id="order-phone" className="text-input" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} maxLength={30} /></div>
          <div className="form-field"><label className="field-label" htmlFor="order-product">Barang dari stok (opsional)</label><select id="order-product" className="text-input select-input" value={productId} onChange={(event) => selectProduct(event.target.value)}><option value="">Pesanan khusus / tidak dari stok</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name} · stok {product.quantity}</option>)}</select></div>
          {!productId && <div className="form-field"><label className="field-label" htmlFor="order-product-name">Nama barang pesanan</label><input id="order-product-name" className="text-input" value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={120} required /></div>}
          <div className="form-field"><label className="field-label" htmlFor="order-quantity">Jumlah</label><input id="order-quantity" className="text-input" type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="order-price">Harga per unit (Rp)</label><RupiahInput id="order-price" value={unitPrice} onValueChange={setUnitPrice} required /></div>
          <div className="form-field"><label className="field-label" htmlFor="order-dp">DP awal (Rp)</label><RupiahInput id="order-dp" value={downPayment} onValueChange={setDownPayment} required /></div>
        </div><div className="form-actions"><span className="form-security-note">Barang dari stok dikurangi saat status Diambil.</span><button className="primary-button" disabled={saving}>{saving ? <span className="button-spinner" /> : <Plus size={16} />}{saving ? "Menyimpan..." : "Buat order"}</button></div></form>
      </section>
      <section className="employee-section"><div className="section-title-row"><div><h2>Daftar order</h2><p className="muted">Pembayaran setiap DP/cicilan dicatat ke laporan kas.</p></div></div>
        {orders.length === 0 ? <EmptyOperations title="Belum ada order pelanggan" /> : <div className="operation-list">{orders.map((order) => {
          const balance = Math.max(0, order.totalPrice - order.paidAmount);
          return <article className="operation-card glass-panel" key={order.id}>
            <div className="operation-row"><div className="operation-row-icon"><ShoppingBag size={18} /></div><div className="operation-row-copy"><strong>{order.productName} × {order.quantity} · {order.customerName}</strong><span>{order.customerPhone || "Tanpa nomor"} · Total {formatRupiah(order.totalPrice)} · Sisa {formatRupiah(balance)}</span></div><span className="task-status">{orderStatusLabel[order.status]}</span></div>
            <div className="operation-card-footer"><span>{order.stockMode === "inventory" ? (order.stockDeducted ? "Stok sudah dikurangi" : "Dari stok toko") : "Pesanan khusus"} · Dibayar {formatRupiah(order.paidAmount)}</span><div className="inline-actions">
              {balance > 0 && order.status !== "cancelled" && <><RupiahInput className="compact-amount-input" aria-label="Nominal pembayaran order" placeholder="Nominal" value={payments[order.id] ?? ""} disabled={processingPayment === order.id} onValueChange={(value) => {
                if (payments[order.id] !== value) setPaymentIds((current) => {
                  const next = { ...current };
                  delete next[order.id];
                  return next;
                });
                setPayments((current) => ({ ...current, [order.id]: value }));
              }} /><button className="primary-button compact-button" type="button" disabled={!payments[order.id] || processingPayment === order.id} onClick={() => void payOrder(order)}>{processingPayment === order.id ? "Menyimpan..." : "Catat bayar"}</button></>}
              {order.status !== "picked_up" && order.status !== "cancelled" && <select aria-label="Status order" className="text-input select-input compact-select" value={order.status} onChange={(event) => void updateOrderStatus(order, event.target.value as CustomerOrderStatus)}><option value="pending">Menunggu</option><option value="ordered">Dipesan</option><option value="ready">Siap diambil</option>{order.paidAmount === 0 && <option value="cancelled">Dibatalkan</option>}</select>}
              {order.status === "ready" && <button className="secondary-button compact-button" type="button" disabled={balance > 0} onClick={() => void handover(order)}>Tandai diambil</button>}
            </div></div>
          </article>;
        })}</div>}
      </section>
    </>
  );
}

function PurchasesModule({ actorUid, products, purchases, onFeedback }: ModuleProps & {
  actorUid: string;
  products: InventoryProduct[];
  purchases: SupplierPurchase[];
}) {
  const { t } = useLanguage();
  const [supplierName, setSupplierName] = useState("");
  const [items, setItems] = useState<Array<{ inventoryId: string; quantity: string; unitCost: string }>>([{ inventoryId: "", quantity: "1", unitCost: "" }]);
  const [saving, setSaving] = useState(false);

  function updateLine(index: number, patch: Partial<typeof items[number]>) {
    setItems((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  }

  async function createPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    onFeedback(null);
    try {
      const purchaseItems: PurchaseOrderItem[] = items.map((item) => {
        const product = products.find((candidate) => candidate.id === item.inventoryId);
        if (!product) throw new Error("Pilih barang untuk setiap baris order belanja.");
        const quantity = Number(item.quantity);
        const unitCost = Number(item.unitCost);
        if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isSafeInteger(unitCost) || unitCost <= 0) {
          throw new Error("Jumlah dan harga beli harus berupa angka Rupiah bulat lebih dari nol.");
        }
        return { inventoryId: product.id, productName: product.name, quantity, unitCost };
      });
      const totalCost = purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
      if (!Number.isSafeInteger(totalCost) || totalCost <= 0) throw new Error("Total belanja tidak valid.");
      if (purchaseItems.length > 100) throw new Error("Satu order belanja maksimal berisi 100 baris barang.");
      const stockUpdates = purchaseItems.reduce<Record<string, number>>((totals, item) => {
        totals[item.inventoryId] = (totals[item.inventoryId] ?? 0) + item.quantity;
        return totals;
      }, {});
      const batch = writeBatch(db!);
      const purchaseRef = doc(collection(db!, "purchaseOrders"));
      batch.set(purchaseRef, {
        supplierName: supplierName.trim(),
        items: purchaseItems,
        inventoryIds: Object.keys(stockUpdates),
        stockUpdates,
        totalCost,
        status: "ordered",
        createdBy: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      appendAuditEventToBatch(batch, db!, {
        actorUid,
        action: "created",
        entity: "purchaseOrder",
        entityId: purchaseRef.id
      });
      await batch.commit();
      setSupplierName("");
      setItems([{ inventoryId: "", quantity: "1", unitCost: "" }]);
      onFeedback({ type: "success", text: "Order belanja dibuat. Saat diterima, biaya masuk kas dan stok bertambah otomatis." });
    } catch (error) {
      onFeedback({ type: "error", text: `Order belanja gagal dibuat. ${errorMessage(error)}` });
    } finally {
      setSaving(false);
    }
  }

  async function receive(purchase: SupplierPurchase) {
    try {
      await receiveSupplierPurchase(db!, purchase.id, actorUid);
      onFeedback({ type: "success", text: "Order diterima. Pengeluaran kas dan penambahan stok berhasil disinkronkan." });
    } catch (error) {
      onFeedback({ type: "error", text: `Penerimaan order gagal. ${errorMessage(error)}` });
    }
  }

  return (
    <>
      <section className="page-heading"><div><div className="eyebrow"><span className="status-dot" /> {t("PENGADAAN BARANG")}</div><h1>{t("Order belanja")}<span className="brand-accent">.</span></h1><p className="muted">{t("Catat pembelian stok dari supplier dan terima barang.")}</p></div><span className="count-pill"><PackageOpen size={14} /> {purchases.length} {t("order")}</span></section>
      {products.length === 0 ? <div className="inline-notice"><Boxes size={16} /> Tambahkan barang pada modul Stok Barang sebelum membuat order belanja.</div> : (
        <section className="form-panel glass-panel"><div className="form-panel-heading"><span className="form-heading-icon"><PackageOpen size={19} /></span><div><h2>Order supplier baru</h2><p className="muted">Penerimaan order akan mencatat pengeluaran dan menambah stok dalam satu transaksi.</p></div></div>
          <form onSubmit={(event) => void createPurchase(event)}><div className="form-grid">
            <div className="form-field form-field-wide"><label className="field-label" htmlFor="purchase-supplier">Nama supplier</label><input id="purchase-supplier" className="text-input" value={supplierName} onChange={(event) => setSupplierName(event.target.value)} maxLength={120} required /></div>
            {items.map((item, index) => <div className="purchase-line form-field form-field-wide" key={index}>
              <div className="form-field"><label className="field-label" htmlFor={`purchase-product-${index}`}>Barang</label><select id={`purchase-product-${index}`} className="text-input select-input" value={item.inventoryId} onChange={(event) => {
                const product = products.find((candidate) => candidate.id === event.target.value);
                updateLine(index, { inventoryId: event.target.value, unitCost: product ? String(product.purchasePrice) : "" });
              }} required><option value="">Pilih barang</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name}</option>)}</select></div>
              <div className="form-field"><label className="field-label" htmlFor={`purchase-qty-${index}`}>Jumlah</label><input id={`purchase-qty-${index}`} className="text-input" type="number" min="1" step="1" value={item.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} required /></div>
              <div className="form-field"><label className="field-label" htmlFor={`purchase-cost-${index}`}>Harga beli/unit (Rp)</label><RupiahInput id={`purchase-cost-${index}`} value={item.unitCost} onValueChange={(value) => updateLine(index, { unitCost: value })} required /></div>
              {items.length > 1 && <button className="text-button" type="button" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}>Hapus baris</button>}
            </div>)}
          </div><div className="form-actions"><button className="secondary-button" type="button" onClick={() => setItems((current) => [...current, { inventoryId: "", quantity: "1", unitCost: "" }])}><Plus size={15} /> Tambah barang</button><span className="form-security-note">Total akan dihitung dari detail barang.</span><button className="primary-button" disabled={saving}>{saving ? <span className="button-spinner" /> : <Plus size={16} />}{saving ? "Menyimpan..." : "Buat order belanja"}</button></div></form>
        </section>
      )}
      <section className="employee-section"><div className="section-title-row"><div><h2>Riwayat order supplier</h2><p className="muted">Klik terima setelah barang diterima toko.</p></div></div>
        {purchases.length === 0 ? <EmptyOperations title="Belum ada order belanja" /> : <div className="operation-list">{purchases.map((purchase) => (
          <article className="operation-card glass-panel" key={purchase.id}>
            <div className="operation-row"><div className="operation-row-icon"><PackageOpen size={18} /></div><div className="operation-row-copy"><strong>{purchase.supplierName}</strong><span>{purchase.items.map((item) => `${item.productName} × ${item.quantity}`).join(" · ")} · Total {formatRupiah(purchase.totalCost)}</span></div><span className="task-status">{purchase.status === "received" ? "Diterima" : purchase.status === "cancelled" ? "Dibatalkan" : "Dipesan"}</span></div>
            {purchase.status === "ordered" && <div className="operation-card-footer"><span>Kas dan stok belum berubah.</span><button className="primary-button compact-button" type="button" onClick={() => void receive(purchase)}>Tandai diterima</button></div>}
          </article>
        ))}</div>}
      </section>
    </>
  );
}

function EmptyOperations({ title }: { title: string }) {
  const { t } = useLanguage();
  return <div className="empty-state glass-panel"><div className="empty-icon"><Boxes size={22} /></div><h3>{t(title)}</h3><p className="muted">{t("Data akan muncul di sini setelah dicatat.")}</p></div>;
}
