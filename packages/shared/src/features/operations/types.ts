import type { StaffPermissions } from "../../types";

export type OperationModuleId =
  | "cash"
  | "inventory"
  | "services"
  | "customerOrders"
  | "purchaseOrders"
  | "activity"
  | "backup";
export type CashDirection = "income" | "expense";
export type CashSource = "manual" | "service" | "customerOrder" | "purchaseOrder";
export type ServiceStatus = "queued" | "working" | "completed" | "collected";
export type CustomerOrderStatus = "pending" | "ordered" | "ready" | "picked_up" | "cancelled";
export type PurchaseOrderStatus = "ordered" | "received" | "cancelled";

export interface CashEntry {
  id: string;
  direction: CashDirection;
  category: string;
  amount: number;
  description: string;
  date: string;
  sourceType: CashSource;
  sourceId: string;
  createdBy: string;
  createdAt?: unknown;
}

export interface InventoryProduct {
  id: string;
  name: string;
  sku: string;
  purchasePrice: number;
  salePrice: number;
  quantity: number;
}

export interface ServiceTicket {
  id: string;
  customerName: string;
  customerPhone: string;
  device: string;
  complaint: string;
  status: ServiceStatus;
  totalCost: number;
  paidAmount: number;
  createdAt?: unknown;
}

export interface CustomerOrder {
  id: string;
  customerName: string;
  customerPhone: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  paidAmount: number;
  stockMode: "inventory" | "specialOrder";
  inventoryId: string | null;
  status: CustomerOrderStatus;
  stockDeducted: boolean;
  createdAt?: unknown;
}

export interface PurchaseOrderItem {
  inventoryId: string;
  productName: string;
  quantity: number;
  unitCost: number;
}

export interface SupplierPurchase {
  id: string;
  supplierName: string;
  items: PurchaseOrderItem[];
  totalCost: number;
  status: PurchaseOrderStatus;
  receivedEntryId?: string;
  createdAt?: unknown;
}

export const OPERATION_MODULES: Array<{ id: OperationModuleId; label: string }> = [
  { id: "cash", label: "Laporan kas" },
  { id: "inventory", label: "Stok barang" },
  { id: "services", label: "Catatan servis" },
  { id: "customerOrders", label: "Order pesanan" },
  { id: "purchaseOrders", label: "Order belanja" },
  { id: "activity", label: "Riwayat aktivitas" },
  { id: "backup", label: "Cadangan data" }
];

export function getAllowedOperationModules(permissions: StaffPermissions): OperationModuleId[] {
  const allowed: OperationModuleId[] = [];
  if (permissions.viewCash || permissions.inputCash) allowed.push("cash");
  if (permissions.manageStock) allowed.push("inventory");
  if (permissions.manageServices) allowed.push("services");
  if (permissions.manageOrders) allowed.push("customerOrders");
  if (permissions.managePurchases) allowed.push("purchaseOrders");
  return allowed;
}
