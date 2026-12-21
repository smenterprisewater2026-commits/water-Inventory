"use server";

import { createClient } from "@/lib/supabase/server";
import { ActionResponse } from "@/types/api.types";

export type SalesTxType =
  | "ORDER_SALE"
  | "POS_SALE"
  | "PAYMENT_COLLECTED"
  | "PURCHASE"
  | "SUPPLIER_PAYMENT"
  | "EXPENSE"
  | "SALARY";

export interface SalesTransactionItem {
  id: string;
  date: string;
  type: SalesTxType;
  direction: "IN" | "OUT" | "ACCRUAL";
  title: string;
  partyName: string;
  reference: string;
  paymentMethod?: string;
  status?: string;
  amount: number;
}

export interface SalesReportData {
  startDate: string;
  endDate: string;
  totalSold: number;
  orderSalesTotal: number;
  posSalesTotal: number;
  totalCollected: number;
  customerPaymentsTotal: number;
  pendingFromCustomers: number;
  periodPendingTotal: number;
  totalBought: number;
  supplierPaidTotal: number;
  totalExpenses: number;
  totalSalaries: number;
  totalMoneyOut: number;
  netCashFlow: number;
  ordersCount: number;
  deliveredOrdersCount: number;
  transactions: SalesTransactionItem[];
}

export async function getSalesReport(params: {
  startDate: string;
  endDate: string;
}): Promise<ActionResponse<SalesReportData>> {
  try {
    const supabase = await createClient();
    const { startDate, endDate } = params;
    const startIso = `${startDate}T00:00:00.000Z`;
    const endIso = `${endDate}T23:59:59.999Z`;

    const [
      ordersRes,
      posRes,
      paymentsRes,
      customersRes,
      purchasesRes,
      supplierPaymentsRes,
      expensesRes,
      salariesRes,
    ] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id, order_number, delivery_date, total_amount, status, payment_status, customer:customers(contact_name, business_name)"
        )
        .neq("status", "CANCELLED")
        .gte("delivery_date", startDate)
        .lte("delivery_date", endDate)
        .order("delivery_date", { ascending: false })
        .limit(500),

      supabase
        .from("pos_sales")
        .select("id, receipt_number, total_amount, payment_method, notes, created_at")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(500),

      supabase
        .from("customer_payments")
        .select(
          "id, payment_number, amount, payment_method, payment_date, notes, customer:customers(contact_name, business_name)"
        )
        .gte("payment_date", startDate)
        .lte("payment_date", endDate)
        .order("payment_date", { ascending: false })
        .limit(500),

      supabase
        .from("customers")
        .select("current_balance"),

      supabase
        .from("purchases")
        .select(
          "id, po_number, purchase_date, total_amount, amount_paid, balance_due, status, payment_status, supplier:suppliers(name)"
        )
        .neq("status", "CANCELLED")
        .gte("purchase_date", startDate)
        .lte("purchase_date", endDate)
        .order("purchase_date", { ascending: false })
        .limit(500),

      supabase
        .from("supplier_payments")
        .select(
          "id, amount, payment_method, payment_date, reference_number, notes, supplier:suppliers(name)"
        )
        .gte("payment_date", startDate)
        .lte("payment_date", endDate)
        .order("payment_date", { ascending: false })
        .limit(500),

      supabase
        .from("expenses")
        .select("id, voucher_number, category, amount, payment_method, expense_date, description")
        .gte("expense_date", startDate)
        .lte("expense_date", endDate)
        .order("expense_date", { ascending: false })
        .limit(500),

      supabase
        .from("salary_payments")
        .select(
          "id, voucher_number, amount_paid, net_paid, payment_method, payment_date, period_month, staff:profiles!salary_payments_staff_id_fkey(full_name)"
        )
        .gte("payment_date", startDate)
        .lte("payment_date", endDate)
        .order("payment_date", { ascending: false })
        .limit(500),
    ]);

    const orders = (ordersRes.data || []) as Array<Record<string, unknown>>;
    const posSales = (posRes.data || []) as Array<Record<string, unknown>>;
    const payments = (paymentsRes.data || []) as Array<Record<string, unknown>>;
    const customers = (customersRes.data || []) as Array<Record<string, unknown>>;
    const purchases = (purchasesRes.data || []) as Array<Record<string, unknown>>;
    const supplierPayments = (supplierPaymentsRes.data || []) as Array<Record<string, unknown>>;
    const expenses = (expensesRes.data || []) as Array<Record<string, unknown>>;
    const salaries = (salariesRes.data || []) as Array<Record<string, unknown>>;

    const getRelName = (rel: unknown, keys: string[], fallback: string): string => {
      const obj = Array.isArray(rel) ? rel[0] : rel;
      if (!obj || typeof obj !== "object") return fallback;
      const rec = obj as Record<string, unknown>;
      for (const k of keys) {
        if (typeof rec[k] === "string" && rec[k]) return rec[k] as string;
      }
      return fallback;
    };

    const orderSalesTotal = orders.reduce((s, o) => s + Number(o.total_amount || 0), 0);
    const posSalesTotal = posSales.reduce((s, p) => s + Number(p.total_amount || 0), 0);
    const totalSold = orderSalesTotal + posSalesTotal;

    const customerPaymentsTotal = payments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalCollected = customerPaymentsTotal + posSalesTotal;

    const pendingFromCustomers = customers.reduce((s, c) => s + Math.max(0, Number(c.current_balance || 0)), 0);
    const periodPendingTotal = orders
      .filter((o) => o.payment_status !== "PAID")
      .reduce((s, o) => s + Number(o.total_amount || 0), 0);

    const totalBought = purchases.reduce((s, p) => s + Number(p.total_amount || 0), 0);
    const supplierPaidTotal = supplierPayments.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const totalSalaries = salaries.reduce((s, sal) => s + Number(sal.net_paid || sal.amount_paid || 0), 0);

    const totalMoneyOut = supplierPaidTotal + totalExpenses + totalSalaries;
    const netCashFlow = totalCollected - totalMoneyOut;

    const deliveredOrdersCount = orders.filter((o) => o.status === "DELIVERED").length;

    const transactions: SalesTransactionItem[] = [];

    for (const o of orders) {
      transactions.push({
        id: `ord-${String(o.id)}`,
        date: String(o.delivery_date || startDate),
        type: "ORDER_SALE",
        direction: "ACCRUAL",
        title: "Delivery Order Sale",
        partyName: getRelName(o.customer, ["business_name", "contact_name"], "Customer"),
        reference: String(o.order_number || ""),
        status: String(o.payment_status || "UNPAID"),
        amount: Number(o.total_amount || 0),
      });
    }

    for (const p of posSales) {
      transactions.push({
        id: `pos-${String(p.id)}`,
        date: String(p.created_at || startDate).split("T")[0],
        type: "POS_SALE",
        direction: "IN",
        title: "Counter POS Sale",
        partyName: String(p.notes || "Walk-in Customer"),
        reference: String(p.receipt_number || ""),
        paymentMethod: String(p.payment_method || "CASH"),
        status: "PAID",
        amount: Number(p.total_amount || 0),
      });
    }

    for (const pay of payments) {
      transactions.push({
        id: `pay-${String(pay.id)}`,
        date: String(pay.payment_date || startDate),
        type: "PAYMENT_COLLECTED",
        direction: "IN",
        title: "Customer Payment Collected",
        partyName: getRelName(pay.customer, ["business_name", "contact_name"], "Customer"),
        reference: String(pay.payment_number || ""),
        paymentMethod: String(pay.payment_method || "CASH"),
        status: "COLLECTED",
        amount: Number(pay.amount || 0),
      });
    }

    for (const pur of purchases) {
      transactions.push({
        id: `po-${String(pur.id)}`,
        date: String(pur.purchase_date || startDate),
        type: "PURCHASE",
        direction: "ACCRUAL",
        title: "Product Purchase (PO)",
        partyName: getRelName(pur.supplier, ["name"], "Supplier"),
        reference: String(pur.po_number || ""),
        status: String(pur.payment_status || pur.status || ""),
        amount: Number(pur.total_amount || 0),
      });
    }

    for (const sp of supplierPayments) {
      transactions.push({
        id: `sp-${String(sp.id)}`,
        date: String(sp.payment_date || startDate),
        type: "SUPPLIER_PAYMENT",
        direction: "OUT",
        title: "Supplier Payment",
        partyName: getRelName(sp.supplier, ["name"], "Supplier"),
        reference: String(sp.reference_number || "PO-PAY"),
        paymentMethod: String(sp.payment_method || "CASH"),
        amount: Number(sp.amount || 0),
      });
    }

    for (const ex of expenses) {
      transactions.push({
        id: `exp-${String(ex.id)}`,
        date: String(ex.expense_date || startDate),
        type: "EXPENSE",
        direction: "OUT",
        title: String(ex.description || ex.category || "Expense"),
        partyName: String(ex.category || "OPERATIONS").replace(/_/g, " "),
        reference: String(ex.voucher_number || ""),
        paymentMethod: String(ex.payment_method || "CASH"),
        amount: Number(ex.amount || 0),
      });
    }

    for (const sal of salaries) {
      transactions.push({
        id: `sal-${String(sal.id)}`,
        date: String(sal.payment_date || startDate),
        type: "SALARY",
        direction: "OUT",
        title: `Staff Salary (${String(sal.period_month || "")})`,
        partyName: getRelName(sal.staff, ["full_name"], "Staff"),
        reference: String(sal.voucher_number || ""),
        paymentMethod: String(sal.payment_method || "CASH"),
        amount: Number(sal.net_paid || sal.amount_paid || 0),
      });
    }

    transactions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

    return {
      success: true,
      data: {
        startDate,
        endDate,
        totalSold,
        orderSalesTotal,
        posSalesTotal,
        totalCollected,
        customerPaymentsTotal,
        pendingFromCustomers,
        periodPendingTotal,
        totalBought,
        supplierPaidTotal,
        totalExpenses,
        totalSalaries,
        totalMoneyOut,
        netCashFlow,
        ordersCount: orders.length,
        deliveredOrdersCount,
        transactions,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load sales report.",
    };
  }
}
