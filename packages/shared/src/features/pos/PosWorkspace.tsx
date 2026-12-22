import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  getDocs,
  increment,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  type DocumentSnapshot
} from "firebase/firestore";
import {
  AlertCircle,
  Boxes,
  Check,
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  ReceiptText,
  Search,
  ShoppingCart,
  Trash2,
  UserRound,
  Wallet,
  X
} from "lucide-react";
import { errorMessage } from "../../auth/AuthProvider";
import { db } from "../../firebase";
import { useLanguage } from "../../i18n/LanguageProvider";
import { EMPTY_PERMISSIONS, type StaffPermissions } from "../../types";
import { RupiahInput } from "../../ui/RupiahInput";
import { getLocalDateKey } from "../attendance";
import type { InventoryProduct } from "../operations/types";
import "./pos-workspace.css";

export interface PosWorkspaceProps {
  actorUid: string;
  actorName: string;
  owner?: boolean;
  permissions?: StaffPermissions;
  onOpenStock?: () => void;
  onOpenInvoices?: () => void;
  onBack?: () => void;
}

type PaymentMethod = "Tunai" | "QRIS" | "Transfer";
type Feedback = { type: "error" | "success"; text: string };

interface ReceiptSummary {
  refNo: string;
  invoiceNo?: string;
  date: string;
  customerName: string;
  paymentMethod: PaymentMethod;
  status: "Lunas" | "DP / Tempo";
  subtotal: number;
  discount: number;
  payableTotal: number;
  paidAmount: number;
  changeAmount: number;
  remainingAmount: number;
  stockUpdated: boolean;
  cashRecorded: boolean;
  invoiceSaved: boolean;
  items: Array<{ name: string; qty: number; price: number; total: number }>;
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

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  }).format(amount);
}

function computeNextInvoiceNo(dateKey: string, existingInvoiceNos: string[]): string {
  const parts = dateKey.split("-");
  const yyyy = parts[0] ?? String(new Date().getFullYear());
  const mm = parts[1] ?? String(new Date().getMonth() + 1).padStart(2, "0");
  const prefix = `INV/${yyyy}/${mm}/`;

  let maxSeq = 0;
  for (const invNo of existingInvoiceNos) {
    if (invNo.startsWith(prefix)) {
      const parsed = parseInt(invNo.slice(prefix.length), 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

export function PosWorkspace({
  actorUid,
  actorName,
  owner = false,
  permissions,
  onOpenStock,
  onOpenInvoices,
  onBack
}: PosWorkspaceProps) {
  const { t } = useLanguage();
  const effectivePermissions = permissions ?? EMPTY_PERMISSIONS;
  const canReadInventory = owner || effectivePermissions.manageStock || effectivePermissions.manageOrders || effectivePermissions.managePurchases;
  const canManageStock = owner || effectivePermissions.manageStock;
  const canInputCash = owner || effectivePermissions.inputCash;
  const canManageInvoices = owner || effectivePermissions.manageOrders;

  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [discountInput, setDiscountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Tunai");
  const [cashReceivedInput, setCashReceivedInput] = useState("");
  const [showCustomerFields, setShowCustomerFields] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [processingMode, setProcessingMode] = useState<"cash" | "invoice" | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [lastReceipt, setLastReceipt] = useState<ReceiptSummary | null>(null);

  useEffect(() => {
    if (!db || !canReadInventory) {
      setLoading(false);
      return;
    }

    setLoading(true);
    return onSnapshot(
      collection(db, "inventory"),
      (snapshot) => {
        const rows = snapshot.docs
          .map((item) => readInventory(item.id, item.data()))
          .filter((item): item is InventoryProduct => item !== null)
          .sort((a, b) => a.name.localeCompare(b.name));
        setProducts(rows);
        setLoading(false);
      },
      (error) => {
        setFeedback({ type: "error", text: `Gagal memuat stok barang: ${error.message}` });
        setLoading(false);
      }
    );
  }, [canReadInventory]);

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term)
    );
  }, [products, searchTerm]);

  const cartEntries = useMemo(() => {
    const entries: Array<{ product: InventoryProduct; qty: number }> = [];
    for (const [productId, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const product = products.find((item) => item.id === productId);
      if (product) entries.push({ product, qty });
    }
    return entries;
  }, [cart, products]);

  const totalQty = cartEntries.reduce((sum, entry) => sum + entry.qty, 0);
  const subtotal = cartEntries.reduce((sum, entry) => sum + Math.round(entry.product.salePrice) * entry.qty, 0);
  const discountAmount = discountInput ? Math.round(Number(discountInput)) : 0;
  const discountInvalid = discountAmount < 0 || discountAmount > subtotal;
  const payableTotal = Math.max(0, subtotal - (discountInvalid ? 0 : discountAmount));
  const hasCashInput = cashReceivedInput.trim() !== "";
  const cashReceivedAmount = hasCashInput ? Math.round(Number(cashReceivedInput)) : 0;
  const changeAmount = cashReceivedAmount >= payableTotal && payableTotal > 0 ? cashReceivedAmount - payableTotal : 0;
  const remainingAmount = hasCashInput && cashReceivedAmount > 0 && cashReceivedAmount < payableTotal
    ? payableTotal - cashReceivedAmount
    : 0;

  function addToCart(product: InventoryProduct) {
    setFeedback(null);
    if (product.salePrice <= 0) {
      setFeedback({ type: "error", text: `Harga jual "${product.name}" masih Rp 0. Atur harga terlebih dahulu di halaman Kelola Stok.` });
      return;
    }
    setCart((prev) => {
      const currentQty = prev[product.id] ?? 0;
      if (canManageStock && currentQty >= product.quantity) {
        setFeedback({ type: "error", text: `Stok "${product.name}" hanya tersedia ${product.quantity} unit.` });
        return prev;
      }
      return { ...prev, [product.id]: currentQty + 1 };
    });
  }

  function decreaseCart(productId: string) {
    setFeedback(null);
    setCart((prev) => {
      const nextQty = (prev[productId] ?? 0) - 1;
      if (nextQty <= 0) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: nextQty };
    });
  }

  function removeFromCart(productId: string) {
    setFeedback(null);
    setCart((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }

  function clearCart() {
    setCart({});
    setDiscountInput("");
    setCashReceivedInput("");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
  }

  async function handleCheckout(withInvoice: boolean) {
    if (!db) {
      setFeedback({ type: "error", text: "Firebase belum dikonfigurasi. Isi konfigurasi di .env.local." });
      return;
    }
    if (cartEntries.length === 0) {
      setFeedback({ type: "error", text: "Keranjang masih kosong. Pilih barang dari daftar stok terlebih dahulu." });
      return;
    }
    if (discountInvalid) {
      setFeedback({ type: "error", text: "Diskon tidak boleh melebihi subtotal transaksi." });
      return;
    }
    if (subtotal <= 0 || payableTotal < 0) {
      setFeedback({ type: "error", text: "Nominal transaksi tidak valid." });
      return;
    }
    if (withInvoice && !canManageInvoices) {
      setFeedback({ type: "error", text: "Akun Anda belum memiliki izin Kelola Order Pesanan untuk membuat faktur." });
      return;
    }
    if (!withInvoice && !canManageStock && !canInputCash) {
      setFeedback({ type: "error", text: "Akun Anda memerlukan izin Kelola Stok atau Input Kas untuk mencatat pembayaran." });
      return;
    }
    if (!withInvoice && hasCashInput && cashReceivedAmount < payableTotal) {
      setFeedback({ type: "error", text: "Uang diterima kurang dari total tagihan. Untuk DP / Tempo, gunakan tombol Bayar + Faktur." });
      return;
    }

    const isPartialInvoice = withInvoice && hasCashInput && cashReceivedAmount > 0 && cashReceivedAmount < payableTotal;
    const invoiceStatus: "Lunas" | "DP / Tempo" = isPartialInvoice ? "DP / Tempo" : "Lunas";
    const cashToRecord = isPartialInvoice ? cashReceivedAmount : payableTotal;
    if (canInputCash && cashToRecord > 0 && !Number.isSafeInteger(cashToRecord)) {
      setFeedback({ type: "error", text: "Nominal pembayaran harus berupa bilangan Rupiah bulat." });
      return;
    }

    setFeedback(null);
    setProcessingMode(withInvoice ? "invoice" : "cash");

    try {
      const firestore = db;
      const today = getLocalDateKey();
      const entryUuid = crypto.randomUUID();
      const finalCustomerName = customerName.trim().slice(0, 120) || "Umum";
      const finalCustomerPhone = customerPhone.trim().slice(0, 40);
      const finalCustomerAddress = customerAddress.trim().slice(0, 500);

      let generatedInvoiceNo: string | undefined;
      if (withInvoice && canManageInvoices) {
        const invoiceSnapshot = await getDocs(collection(firestore, "invoices"));
        const existingNumbers = invoiceSnapshot.docs
          .map((snap) => snap.data().invoiceNo)
          .filter((value): value is string => typeof value === "string");
        generatedInvoiceNo = computeNextInvoiceNo(today, existingNumbers);
      }

      const refNo = generatedInvoiceNo ?? `POS-${Date.now().toString().slice(-6)}`;
      const itemSummaryText = cartEntries
        .map(({ product, qty }) => `${product.name} x${qty}`)
        .join(", ");
      const cashDescription = (
        `POS ${refNo} (${paymentMethod}) · ${finalCustomerName} · ${itemSummaryText}`
      ).slice(0, 250);

      await runTransaction(firestore, async (transaction) => {
        const inventoryRefs = canManageStock
          ? cartEntries.map(({ product }) => doc(firestore, "inventory", product.id))
          : [];
        const inventorySnapshots: DocumentSnapshot[] = [];
        for (const ref of inventoryRefs) {
          inventorySnapshots.push(await transaction.get(ref));
        }

        const shouldRecordCash = canInputCash && cashToRecord > 0;
        const cashEntryRef = shouldRecordCash
          ? doc(firestore, "cashEntries", `${actorUid}_${entryUuid}`)
          : null;
        const cashEntrySnapshot = cashEntryRef ? await transaction.get(cashEntryRef) : null;

        const invoiceRef = generatedInvoiceNo
          ? doc(firestore, "invoices", encodeURIComponent(generatedInvoiceNo))
          : null;
        const invoiceDocSnapshot = invoiceRef ? await transaction.get(invoiceRef) : null;

        // Validate reads
        const stockUpdates: Array<{ ref: (typeof inventoryRefs)[number]; nextQuantity: number }> = [];
        if (canManageStock) {
          for (let index = 0; index < cartEntries.length; index += 1) {
            const entry = cartEntries[index];
            const snapshot = inventorySnapshots[index];
            const ref = inventoryRefs[index];
            if (!entry || !snapshot || !ref || !snapshot.exists()) {
              throw new Error(`Barang "${entry?.product.name ?? "tidak dikenal"}" tidak ditemukan di Kelola Stok.`);
            }
            const data = snapshot.data();
            const currentQty = typeof data?.quantity === "number" ? data.quantity : 0;
            if (!Number.isInteger(currentQty) || currentQty < entry.qty) {
              throw new Error(`Stok "${entry.product.name}" tidak cukup (tersisa ${currentQty} unit).`);
            }
            stockUpdates.push({ ref, nextQuantity: currentQty - entry.qty });
          }
        }

        if (cashEntrySnapshot && cashEntrySnapshot.exists()) {
          throw new Error("ID transaksi kas sudah digunakan. Silakan coba lagi.");
        }
        if (invoiceDocSnapshot && invoiceDocSnapshot.exists()) {
          throw new Error(`Nomor faktur ${generatedInvoiceNo} sudah terpakai. Silakan tekan tombol lagi.`);
        }

        // Apply atomic writes
        for (const update of stockUpdates) {
          transaction.update(update.ref, {
            quantity: update.nextQuantity,
            updatedAt: serverTimestamp()
          });
        }

        if (cashEntryRef) {
          const summaryRef = doc(firestore, "cashSummary", "main");
          transaction.set(cashEntryRef, {
            direction: "income",
            category: "Penjualan POS",
            amount: cashToRecord,
            description: cashDescription,
            date: today,
            sourceType: "manual",
            sourceId: refNo,
            createdBy: actorUid,
            createdAt: serverTimestamp()
          });
          transaction.set(summaryRef, {
            balance: increment(cashToRecord),
            lastEntryId: cashEntryRef.id,
            updatedAt: serverTimestamp()
          }, { merge: true });
        }

        if (invoiceRef && generatedInvoiceNo) {
          const invoiceItems = cartEntries.slice(0, 100).map(({ product, qty }) => {
            const unitPrice = Math.round(product.salePrice);
            return {
              desc: (product.sku ? `${product.name} (${product.sku})` : product.name).slice(0, 300),
              qty,
              unit: "Pcs",
              price: unitPrice,
              total: unitPrice * qty
            };
          });
          const invoiceDp = invoiceStatus === "DP / Tempo" ? cashReceivedAmount : 0;
          const invoiceGrandTotal = invoiceStatus === "DP / Tempo"
            ? Math.max(0, subtotal - discountAmount - invoiceDp)
            : Math.max(0, subtotal - discountAmount);
          const noteParts = [`Pembayaran POS: ${paymentMethod}`];
          if (changeAmount > 0) noteParts.push(`Kembalian ${formatRupiah(changeAmount)}`);

          transaction.set(invoiceRef, {
            invoiceNo: generatedInvoiceNo,
            date: today,
            status: invoiceStatus,
            signer: actorName.trim().slice(0, 120),
            services: [],
            customer: {
              name: finalCustomerName,
              address: finalCustomerAddress,
              phone: finalCustomerPhone
            },
            items: invoiceItems,
            subtotal,
            discount: discountAmount,
            dp: invoiceDp,
            grandTotal: invoiceGrandTotal,
            notes: noteParts.join(" · ").slice(0, 2000),
            createdBy: actorUid,
            createdAt: serverTimestamp(),
            updatedBy: actorUid,
            updatedAt: serverTimestamp()
          });
        }
      });

      const receipt: ReceiptSummary = {
        refNo,
        invoiceNo: generatedInvoiceNo,
        date: today,
        customerName: finalCustomerName,
        paymentMethod,
        status: invoiceStatus,
        subtotal,
        discount: discountAmount,
        payableTotal,
        paidAmount: hasCashInput ? cashReceivedAmount : payableTotal,
        changeAmount,
        remainingAmount,
        stockUpdated: canManageStock,
        cashRecorded: canInputCash && cashToRecord > 0,
        invoiceSaved: Boolean(generatedInvoiceNo),
        items: cartEntries.map(({ product, qty }) => ({
          name: product.name,
          qty,
          price: Math.round(product.salePrice),
          total: Math.round(product.salePrice) * qty
        }))
      };

      setLastReceipt(receipt);
      clearCart();
      setFeedback({
        type: "success",
        text: generatedInvoiceNo
          ? `Transaksi ${formatRupiah(payableTotal)} berhasil & faktur ${generatedInvoiceNo} tersimpan ke Firestore.`
          : `Pembayaran ${formatRupiah(payableTotal)} (${paymentMethod}) berhasil dicatat.`
      });
    } catch (error) {
      setFeedback({ type: "error", text: `Transaksi gagal diproses. ${errorMessage(error)}` });
    } finally {
      setProcessingMode(null);
    }
  }

  if (!db) {
    return (
      <div className="inline-notice">
        <AlertCircle size={16} /> {t("Firebase belum dikonfigurasi. Isi konfigurasi di")} <code>.env.local</code>.
      </div>
    );
  }

  if (!canReadInventory) {
    return (
      <div className="page-stack">
        <section className="page-heading">
          <div>
            <div className="eyebrow"><span className="status-dot" /> POINT OF SALE</div>
            <h1>POS<span className="brand-accent">.</span></h1>
            <p className="muted">Akun Anda belum memiliki akses ke data stok barang.</p>
          </div>
          {onBack && (
            <button type="button" className="secondary-button" onClick={onBack}>{t("Kembali")}</button>
          )}
        </section>
        <div className="inline-notice">
          <AlertCircle size={16} /> Minta owner mengaktifkan izin <strong>Kelola Stok</strong>, <strong>Kelola Order Pesanan</strong>, atau <strong>Kelola Order Belanja</strong> untuk membuka kasir POS.
        </div>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <div className="eyebrow"><span className="status-dot" /> POINT OF SALE</div>
          <h1>POS<span className="brand-accent">.</span></h1>
          <p className="muted">Terhubung langsung ke stok barang di halaman Kelola Stok.</p>
        </div>
        <div className="pos-header-actions">
          <span className="count-pill"><Boxes size={14} /> {products.length} {t("barang")}</span>
          {onOpenStock && (
            <button type="button" className="secondary-button compact-button" onClick={onOpenStock}>
              <Boxes size={15} /> Kelola Stok
            </button>
          )}
          {onBack && (
            <button type="button" className="secondary-button compact-button" onClick={onBack}>
              {t("Kembali")}
            </button>
          )}
        </div>
      </section>

      <div className="pos-sync-strip">
        <span className={`pos-sync-chip ${canManageStock ? "pos-sync-active" : ""}`}>
          <i /> {canManageStock ? "Potong stok otomatis: Aktif" : "Stok: Hanya baca (butuh izin Kelola Stok)"}
        </span>
        <span className={`pos-sync-chip ${canInputCash ? "pos-sync-active" : ""}`}>
          <i /> {canInputCash ? "Catat ke Laporan Kas: Aktif" : "Kas: Butuh izin Input Kas"}
        </span>
        <span className={`pos-sync-chip ${canManageInvoices ? "pos-sync-active" : ""}`}>
          <i /> {canManageInvoices ? "Simpan Faktur Firestore: Aktif" : "Faktur: Butuh izin Kelola Order Pesanan"}
        </span>
      </div>

      {feedback && (
        <div className={`feedback-banner ${feedback.type === "error" ? "feedback-error" : "feedback-success"}`} role="status">
          {feedback.type === "success" ? <Check size={17} /> : <AlertCircle size={17} />}
          <span>{feedback.text}</span>
          <button type="button" className="feedback-close" aria-label={t("Tutup pesan")} onClick={() => setFeedback(null)}>
            <X size={16} />
          </button>
        </div>
      )}

      {lastReceipt && (
        <section className="pos-receipt-card glass-panel">
          <div className="pos-panel-header">
            <div>
              <h2>Transaksi terakhir: {lastReceipt.refNo}</h2>
              <p>{lastReceipt.date} · {lastReceipt.customerName} · {lastReceipt.paymentMethod} · {lastReceipt.status}</p>
            </div>
            <div className="pos-header-actions">
              {lastReceipt.invoiceSaved && onOpenInvoices && (
                <button type="button" className="primary-button compact-button" onClick={onOpenInvoices}>
                  <ReceiptText size={14} /> Buka Faktur
                </button>
              )}
              <button type="button" className="feedback-close" aria-label="Tutup ringkasan" onClick={() => setLastReceipt(null)}>
                <X size={15} />
              </button>
            </div>
          </div>
          <div className="pos-receipt-meta">
            <span>{lastReceipt.stockUpdated ? "✓ Stok diperbarui" : "– Stok tidak dipotong"}</span>
            <span>{lastReceipt.cashRecorded ? "✓ Masuk Laporan Kas" : "– Kas tidak dicatat"}</span>
            <span>{lastReceipt.invoiceSaved ? `✓ Faktur ${lastReceipt.invoiceNo} tersimpan` : "– Tanpa faktur"}</span>
          </div>
          <div className="pos-receipt-items">
            {lastReceipt.items.map((item, idx) => (
              <div className="pos-receipt-item-row" key={`${item.name}-${idx}`}>
                <span>{item.name} × {item.qty}</span>
                <strong>{formatRupiah(item.total)}</strong>
              </div>
            ))}
            <div className="pos-receipt-item-row" style={{ paddingTop: 6, borderTop: "1px solid var(--border)" }}>
              <span>Total</span>
              <strong>{formatRupiah(lastReceipt.payableTotal)}</strong>
            </div>
            {lastReceipt.changeAmount > 0 && (
              <div className="pos-receipt-item-row">
                <span className="muted">Kembalian</span>
                <span>{formatRupiah(lastReceipt.changeAmount)}</span>
              </div>
            )}
            {lastReceipt.remainingAmount > 0 && (
              <div className="pos-receipt-item-row">
                <span className="muted">Sisa tagihan (DP / Tempo)</span>
                <span>{formatRupiah(lastReceipt.remainingAmount)}</span>
              </div>
            )}
          </div>
        </section>
      )}

      <div className="pos-layout">
        <section className="pos-catalog-panel glass-panel">
          <div className="pos-panel-header">
            <div>
              <h2>Katalog stok barang</h2>
              <p>Data diambil langsung dari koleksi stok ERP (tanpa data dummy).</p>
            </div>
          </div>

          <div className="guide-search">
            <Search size={16} />
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Cari nama barang atau SKU..."
              aria-label="Cari barang"
            />
          </div>

          {loading ? (
            <div className="empty-state">
              <span className="loader-ring" />
              <p>Memuat daftar barang dari Kelola Stok...</p>
            </div>
          ) : products.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon"><Boxes size={22} /></span>
              <h3>Belum ada barang di Kelola Stok</h3>
              <p>Tambahkan produk terlebih dahulu lewat form input di halaman Kelola Stok agar otomatis muncul di sini.</p>
              {onOpenStock && (
                <button type="button" className="primary-button compact-button" onClick={onOpenStock}>
                  <Plus size={15} /> Buka Kelola Stok
                </button>
              )}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon"><Search size={22} /></span>
              <h3>Barang tidak ditemukan</h3>
              <p>Tidak ada barang yang cocok dengan kata kunci "{searchTerm}".</p>
            </div>
          ) : (
            <div className="pos-product-grid">
              {filteredProducts.map((product) => {
                const inCart = cart[product.id] ?? 0;
                const outOfStock = canManageStock && product.quantity <= 0;
                const maxReached = canManageStock && inCart >= product.quantity;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={outOfStock || maxReached}
                    onClick={() => addToCart(product)}
                    className={`pos-product-card ${inCart > 0 ? "pos-product-selected" : ""}`}
                  >
                    <div className="pos-product-top">
                      <span className="pos-product-sku">{product.sku || "Tanpa SKU"}</span>
                      <span className="pos-product-name">{product.name}</span>
                    </div>
                    <div className="pos-product-footer">
                      <span className="pos-product-price">{formatRupiah(product.salePrice)}</span>
                      {inCart > 0 ? (
                        <span className="pos-product-in-cart">×{inCart}</span>
                      ) : (
                        <span className={`stock-badge ${product.quantity <= 2 ? "stock-low" : ""}`}>
                          {product.quantity <= 0 ? "Habis" : `${product.quantity} unit`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <aside className="pos-cart-panel glass-panel">
          <div className="pos-panel-header">
            <div>
              <h2>Keranjang ({totalQty})</h2>
              <p>Pilih barang untuk memulai transaksi.</p>
            </div>
            {cartEntries.length > 0 && (
              <button type="button" className="secondary-button compact-button" onClick={clearCart}>
                <Trash2 size={13} /> Reset
              </button>
            )}
          </div>

          <div className="pos-cart-list">
            {cartEntries.length === 0 ? (
              <div className="pos-cart-empty">
                <ShoppingCart size={20} />
                <span>Keranjang kosong</span>
              </div>
            ) : (
              cartEntries.map(({ product, qty }) => (
                <div className="pos-cart-row" key={product.id}>
                  <div className="pos-cart-copy">
                    <strong>{product.name}</strong>
                    <span>{formatRupiah(product.salePrice)} × {qty} = {formatRupiah(Math.round(product.salePrice) * qty)}</span>
                  </div>
                  <div className="pos-qty-controls">
                    <button
                      type="button"
                      className="pos-qty-button"
                      aria-label={`Kurangi ${product.name}`}
                      onClick={() => decreaseCart(product.id)}
                    >
                      <Minus size={12} />
                    </button>
                    <span className="pos-qty-value">{qty}</span>
                    <button
                      type="button"
                      className="pos-qty-button"
                      disabled={canManageStock && qty >= product.quantity}
                      aria-label={`Tambah ${product.name}`}
                      onClick={() => addToCart(product)}
                    >
                      <Plus size={12} />
                    </button>
                    <button
                      type="button"
                      className="pos-qty-button pos-qty-remove"
                      aria-label={`Hapus ${product.name}`}
                      onClick={() => removeFromCart(product.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pos-section-divider">
            <button
              type="button"
              className="pos-customer-toggle"
              onClick={() => setShowCustomerFields((current) => !current)}
            >
              <UserRound size={14} />
              <span>Data pelanggan (opsional untuk faktur)</span>
              {showCustomerFields ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </button>
            {showCustomerFields && (
              <div className="pos-customer-fields">
                <input
                  type="text"
                  className="text-input"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  maxLength={120}
                  placeholder="Nama pelanggan / instansi"
                />
                <input
                  type="text"
                  className="text-input"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(event.target.value)}
                  maxLength={40}
                  placeholder="No. HP / WhatsApp"
                />
                <input
                  type="text"
                  className="text-input"
                  value={customerAddress}
                  onChange={(event) => setCustomerAddress(event.target.value)}
                  maxLength={500}
                  placeholder="Alamat"
                />
              </div>
            )}
          </div>

          <div className="pos-section-divider">
            <div className="form-field">
              <label className="field-label" htmlFor="pos-discount">Diskon (Rp)</label>
              <RupiahInput
                id="pos-discount"
                value={discountInput}
                onValueChange={setDiscountInput}
                placeholder="0"
              />
            </div>

            <div className="pos-pay-methods" role="group" aria-label="Metode pembayaran">
              {(["Tunai", "QRIS", "Transfer"] as PaymentMethod[]).map((method) => (
                <button
                  key={method}
                  type="button"
                  className={`operation-tab ${paymentMethod === method ? "operation-tab-active" : ""}`}
                  onClick={() => setPaymentMethod(method)}
                >
                  {method}
                </button>
              ))}
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="pos-cash-received">Uang diterima (Rp, opsional)</label>
              <RupiahInput
                id="pos-cash-received"
                value={cashReceivedInput}
                onValueChange={setCashReceivedInput}
                placeholder="Kosongkan jika bayar pas"
              />
            </div>

            <div className="pos-summary-row">
              <span>Subtotal</span>
              <strong>{formatRupiah(subtotal)}</strong>
            </div>
            {discountAmount > 0 && !discountInvalid && (
              <div className="pos-summary-row">
                <span>Diskon</span>
                <strong>−{formatRupiah(discountAmount)}</strong>
              </div>
            )}
            <div className="pos-summary-row pos-summary-total">
              <span>Total</span>
              <strong>{formatRupiah(payableTotal)}</strong>
            </div>
            {changeAmount > 0 && (
              <div className="pos-summary-row">
                <span>Kembalian</span>
                <strong>{formatRupiah(changeAmount)}</strong>
              </div>
            )}
            {remainingAmount > 0 && (
              <div className="pos-summary-row">
                <span>Sisa (DP / Tempo)</span>
                <strong className="text-expense">{formatRupiah(remainingAmount)}</strong>
              </div>
            )}

            <div className="pos-action-buttons">
              <button
                type="button"
                className="secondary-button pos-pay-only-btn"
                disabled={processingMode !== null || cartEntries.length === 0}
                onClick={() => void handleCheckout(false)}
              >
                {processingMode === "cash" ? <span className="button-spinner" /> : <Wallet size={15} />}
                <span>{processingMode === "cash" ? "Memproses..." : "Bayar Saja"}</span>
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={processingMode !== null || cartEntries.length === 0 || !canManageInvoices}
                onClick={() => void handleCheckout(true)}
              >
                {processingMode === "invoice" ? <span className="button-spinner" /> : <ReceiptText size={15} />}
                <span>{processingMode === "invoice" ? "Menyimpan..." : "Bayar + Faktur"}</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
