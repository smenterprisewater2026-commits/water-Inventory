export type AuditAction = "INSERT" | "UPDATE" | "DELETE" | "REVERSAL" | "DISPATCH";

export interface AuditFieldDiff {
  field: string;
  label: string;
  before: string;
  after: string;
}

export interface AuditEventRecord {
  id: string;
  table_name: string;
  module_label: string;
  action: AuditAction;
  record_id: string;
  summary: string;
  actor_name: string;
  actor_role: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  changed_fields: AuditFieldDiff[];
  created_at: string;
  source: "AUDIT_LOG" | "LIVE_RECORD";
}

export interface AuditSummaryStats {
  total: number;
  today: number;
  inserts: number;
  updates: number;
  deletes: number;
  uniqueActors: number;
}

export interface AuditTrailPayload {
  events: AuditEventRecord[];
  stats: AuditSummaryStats;
}

export const MODULE_LABELS: Record<string, string> = {
  orders: "Orders",
  customers: "Customers",
  products: "Catalog SKUs",
  inventory_balances: "Stock & Inventory",
  stock_movements: "Stock Movements",
  delivery_stops: "Deliveries",
  customer_payments: "Customer Payments",
  invoices: "Invoices",
  pos_sales: "POS Sales",
  purchases: "Purchases",
  suppliers: "Suppliers",
  supplier_payments: "Supplier Payments",
  expenses: "Expenses",
  salary_payments: "Salaries",
  salary_advances: "Salary Advances",
  cash_handovers: "Cash Handovers",
  profiles: "Staff & Access",
  business_settings: "Business Settings",
};

const IGNORED_DIFF_FIELDS = new Set([
  "updated_at",
  "created_at",
  "id",
  "idempotency_key",
  "login_pin",
]);

export function formatFieldLabel(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatAuditValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "number") return String(val);
  if (typeof val === "string") {
    if (/^\d{4}-\d{2}-\d{2}T/.test(val)) {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
      }
    }
    return val.length > 80 ? `${val.slice(0, 77)}...` : val;
  }
  try {
    const s = JSON.stringify(val);
    return s.length > 80 ? `${s.slice(0, 77)}...` : s;
  } catch {
    return String(val);
  }
}

export function computeFieldDiffs(
  oldData: Record<string, unknown> | null,
  newData: Record<string, unknown> | null
): AuditFieldDiff[] {
  if (!oldData || !newData) return [];
  const keys = Array.from(new Set([...Object.keys(oldData), ...Object.keys(newData)]));
  const diffs: AuditFieldDiff[] = [];

  for (const key of keys) {
    if (IGNORED_DIFF_FIELDS.has(key)) continue;
    const prev = oldData[key];
    const next = newData[key];
    if (JSON.stringify(prev) === JSON.stringify(next)) continue;
    diffs.push({
      field: key,
      label: formatFieldLabel(key),
      before: formatAuditValue(prev),
      after: formatAuditValue(next),
    });
  }

  return diffs;
}

export function buildAuditSummary(
  tableName: string,
  action: AuditAction,
  oldData: Record<string, unknown> | null,
  newData: Record<string, unknown> | null,
  diffs: AuditFieldDiff[]
): string {
  const row = newData || oldData || {};
  const verb =
    action === "INSERT"
      ? "Created"
      : action === "UPDATE"
      ? "Updated"
      : action === "DELETE"
      ? "Deleted"
      : action === "DISPATCH"
      ? "Dispatched"
      : "Reversed";

  switch (tableName) {
    case "orders": {
      const num = row.order_number ? `#${row.order_number}` : "order";
      const amt = row.total_amount !== undefined ? ` (₹${row.total_amount})` : "";
      const st = row.status ? ` • ${String(row.status).replace(/_/g, " ")}` : "";
      return `${verb} order ${num}${amt}${st}`;
    }
    case "customers": {
      const name = (row.contact_name || row.business_name || "customer") as string;
      const phone = row.phone ? ` (${row.phone})` : "";
      return `${verb} customer ${name}${phone}`;
    }
    case "products": {
      const name = (row.name || row.sku || "SKU") as string;
      return `${verb} catalog SKU "${name}"`;
    }
    case "inventory_balances": {
      const qty = row.quantity_on_hand !== undefined ? `${row.quantity_on_hand} units on hand` : "";
      if (action === "UPDATE" && oldData?.quantity_on_hand !== undefined && newData?.quantity_on_hand !== undefined) {
        return `Stock changed: ${oldData.quantity_on_hand} → ${newData.quantity_on_hand} units`;
      }
      return `${verb} warehouse stock ${qty}`.trim();
    }
    case "stock_movements": {
      const mt = String(row.movement_type || "movement").replace(/_/g, " ");
      const qty = row.quantity !== undefined ? ` (${row.quantity} units)` : "";
      return `Stock ${mt}${qty}`;
    }
    case "customer_payments": {
      const amt = row.amount !== undefined ? `₹${row.amount}` : "";
      const mode = row.payment_method ? ` via ${row.payment_method}` : "";
      return `${verb} customer payment ${amt}${mode}`.trim();
    }
    case "pos_sales": {
      const rec = row.receipt_number ? `#${row.receipt_number}` : "";
      const amt = row.total_amount !== undefined ? ` (₹${row.total_amount})` : "";
      return `${verb} POS sale ${rec}${amt}`.trim();
    }
    case "expenses": {
      const cat = String(row.category || "expense").replace(/_/g, " ");
      const amt = row.amount !== undefined ? `₹${row.amount}` : "";
      return `${verb} expense ${amt} • ${cat}`.trim();
    }
    case "profiles": {
      const name = (row.full_name || row.email || "user") as string;
      const role = row.role ? ` (${row.role})` : "";
      return `${verb} staff/user profile ${name}${role}`;
    }
    case "suppliers": {
      const name = (row.name || "supplier") as string;
      return `${verb} supplier ${name}`;
    }
    case "purchases": {
      const po = row.po_number ? `#${row.po_number}` : "purchase order";
      const amt = row.total_amount !== undefined ? ` (₹${row.total_amount})` : "";
      return `${verb} purchase ${po}${amt}`;
    }
    case "salary_payments": {
      const amt = row.net_paid ?? row.amount_paid ?? "";
      return `${verb} salary payment ${amt ? `₹${amt}` : ""}`.trim();
    }
    case "delivery_stops": {
      const st = row.status ? ` • ${String(row.status).replace(/_/g, " ")}` : "";
      return `${verb} delivery stop${st}`;
    }
    default: {
      const label = MODULE_LABELS[tableName] || formatFieldLabel(tableName);
      const changed = diffs.length > 0 ? ` (${diffs.slice(0, 2).map((d) => d.label).join(", ")})` : "";
      return `${verb} ${label}${changed}`;
    }
  }
}
