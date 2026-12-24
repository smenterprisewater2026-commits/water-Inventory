"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getVerifiedUserId } from "@/lib/auth/verify-user";
import { WALKIN_PHONE } from "@/lib/walkin";
import { ActionResponse } from "@/types/api.types";

export interface StaffCustomerCardItem {
  id: string;
  contact_name: string;
  business_name: string | null;
  phone: string;
  address: string;
  customer_type: string;
  current_balance: number;
  total_full_jars_holding: number;
  total_empty_jars_holding: number;
  total_jars_holding: number;
}

export interface StaffCustomerKhataOrder {
  id: string;
  order_number: string;
  delivery_date: string;
  status: string;
  payment_status: string;
  total_amount: number;
  notes: string | null;
  items: Array<{ product_name: string; quantity: number; unit_price: number; total_amount: number }>;
}

export interface StaffCustomerKhataPayment {
  id: string;
  payment_number: string;
  payment_date: string;
  amount: number;
  payment_method: string;
  notes: string | null;
}

export interface StaffCustomerKhataData {
  customer: StaffCustomerCardItem;
  orders: StaffCustomerKhataOrder[];
  payments: StaffCustomerKhataPayment[];
}

export async function getStaffCustomerSummaries(): Promise<ActionResponse<StaffCustomerCardItem[]>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("customers")
      .select(
        "id, contact_name, business_name, phone, address, customer_type, current_balance, total_full_jars_holding, total_empty_jars_holding"
      )
      .eq("is_active", true)
      .neq("phone", WALKIN_PHONE)
      .order("contact_name", { ascending: true });

    if (error) return { success: false, error: error.message };

    const items: StaffCustomerCardItem[] = (data || []).map((c) => {
      const full = Number(c.total_full_jars_holding || 0);
      const empty = Number(c.total_empty_jars_holding || 0);
      return {
        id: c.id,
        contact_name: c.contact_name,
        business_name: c.business_name || null,
        phone: c.phone || "",
        address: c.address || "",
        customer_type: c.customer_type || "B2C",
        current_balance: Number(c.current_balance || 0),
        total_full_jars_holding: full,
        total_empty_jars_holding: empty,
        total_jars_holding: full + empty,
      };
    });

    return { success: true, data: items };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load customers.",
    };
  }
}

export async function getStaffCustomerKhata(
  customerId: string
): Promise<ActionResponse<StaffCustomerKhataData>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const admin = createAdminClient();
    const [custRes, ordRes, payRes] = await Promise.all([
      admin
        .from("customers")
        .select(
          "id, contact_name, business_name, phone, address, customer_type, current_balance, total_full_jars_holding, total_empty_jars_holding"
        )
        .eq("id", customerId)
        .single(),
      admin
        .from("orders")
        .select(
          `
          id,
          order_number,
          delivery_date,
          status,
          payment_status,
          total_amount,
          notes,
          order_items (
            quantity,
            unit_price,
            total_amount,
            product:products ( name )
          )
        `
        )
        .eq("customer_id", customerId)
        .order("delivery_date", { ascending: false })
        .limit(50),
      admin
        .from("customer_payments")
        .select("id, payment_number, payment_date, amount, payment_method, notes")
        .eq("customer_id", customerId)
        .order("payment_date", { ascending: false })
        .limit(50),
    ]);

    if (custRes.error || !custRes.data) {
      return { success: false, error: custRes.error?.message || "Customer not found." };
    }

    const c = custRes.data;
    const full = Number(c.total_full_jars_holding || 0);
    const empty = Number(c.total_empty_jars_holding || 0);

    const customer: StaffCustomerCardItem = {
      id: c.id,
      contact_name: c.contact_name,
      business_name: c.business_name || null,
      phone: c.phone || "",
      address: c.address || "",
      customer_type: c.customer_type || "B2C",
      current_balance: Number(c.current_balance || 0),
      total_full_jars_holding: full,
      total_empty_jars_holding: empty,
      total_jars_holding: full + empty,
    };

    const orders: StaffCustomerKhataOrder[] = (ordRes.data || []).map((o) => {
      const itemsRaw = Array.isArray(o.order_items) ? o.order_items : [];
      return {
        id: o.id,
        order_number: o.order_number,
        delivery_date: o.delivery_date,
        status: o.status,
        payment_status: o.payment_status,
        total_amount: Number(o.total_amount || 0),
        notes: o.notes || null,
        items: itemsRaw.map((it: { quantity?: number; unit_price?: number; total_amount?: number; product?: { name?: string } | Array<{ name?: string }> | null }) => {
          const prodObj = Array.isArray(it.product) ? it.product[0] : it.product;
          return {
            product_name: prodObj?.name || "Water Product",
            quantity: Number(it.quantity || 0),
            unit_price: Number(it.unit_price || 0),
            total_amount: Number(it.total_amount || 0),
          };
        }),
      };
    });

    const payments: StaffCustomerKhataPayment[] = (payRes.data || []).map((p) => ({
      id: p.id,
      payment_number: p.payment_number,
      payment_date: p.payment_date,
      amount: Number(p.amount || 0),
      payment_method: p.payment_method || "CASH",
      notes: p.notes || null,
    }));

    return {
      success: true,
      data: { customer, orders, payments },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load customer khata.",
    };
  }
}

/**
 * Allows delivery staff to collect previous due money from a customer
 * (either extra amount paid alongside a delivery, or standalone due collection).
 * FIFO-clears unpaid invoices and reduces customers.current_balance accurately.
 */
export async function collectCustomerDueAsStaff(input: {
  customerId: string;
  amount: number;
  paymentMethod: "CASH" | "UPI";
  paymentDate?: string;
  notes?: string;
}): Promise<ActionResponse<{ paymentNumber: string; newBalance: number }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const amount = Math.round((Number(input.amount) || 0) * 100) / 100;
    if (amount <= 0) {
      return { success: false, error: "Collection amount must be greater than zero." };
    }

    const admin = createAdminClient();
    const payDate = input.paymentDate || new Date().toISOString().split("T")[0];
    const paymentNumber = `DUE-${payDate.replace(/-/g, "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    const { data: cust, error: custErr } = await admin
      .from("customers")
      .select("id, current_balance")
      .eq("id", input.customerId)
      .single();

    if (custErr || !cust) {
      return { success: false, error: custErr?.message || "Customer not found." };
    }

    const prevBalance = Number(cust.current_balance || 0);
    const newBalance = Math.max(0, Math.round((prevBalance - amount) * 100) / 100);

    // 1. Insert payment record
    const { error: payErr } = await admin.from("customer_payments").insert({
      payment_number: paymentNumber,
      customer_id: input.customerId,
      amount,
      payment_method: input.paymentMethod,
      collected_by_staff_id: userId,
      payment_date: payDate,
      notes: input.notes?.trim() || "Due collection by delivery staff",
    });

    if (payErr) return { success: false, error: payErr.message };

    // 2. FIFO-settle open unpaid/partially paid invoices
    const { data: openInvoices } = await admin
      .from("invoices")
      .select("id, order_id, balance_due, total_amount")
      .eq("customer_id", input.customerId)
      .gt("balance_due", 0)
      .neq("status", "CANCELLED")
      .order("invoice_date", { ascending: true });

    let remaining = amount;
    for (const inv of openInvoices || []) {
      if (remaining <= 0) break;
      const due = Number(inv.balance_due || 0);
      if (due <= 0) continue;
      const apply = Math.min(remaining, due);
      const nextDue = Math.max(0, Math.round((due - apply) * 100) / 100);
      const nextStatus = nextDue <= 0 ? "PAID" : "PARTIALLY_PAID";

      await admin
        .from("invoices")
        .update({ balance_due: nextDue, status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", inv.id);

      if (inv.order_id) {
        await admin
          .from("orders")
          .update({ payment_status: nextStatus, updated_at: new Date().toISOString() })
          .eq("id", inv.order_id);
      }

      remaining = Math.round((remaining - apply) * 100) / 100;
    }

    // 3. Update customer current balance
    const { error: balErr } = await admin
      .from("customers")
      .update({ current_balance: newBalance, updated_at: new Date().toISOString() })
      .eq("id", input.customerId);

    if (balErr) return { success: false, error: balErr.message };

    return {
      success: true,
      data: { paymentNumber, newBalance },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to record due collection.",
    };
  }
}
