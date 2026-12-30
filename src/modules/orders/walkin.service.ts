"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getVerifiedUserId } from "@/lib/auth/verify-user";
import { WALKIN_NAME, WALKIN_PHONE, parseWalkInOrder } from "@/lib/walkin";
import { ActionResponse } from "@/types/api.types";
import type { CustomerRecord } from "@/modules/customers/customer.schema";

export interface WalkInCustomerInfo {
  id: string;
  contact_name: string;
  phone: string;
  address: string;
}

export interface WalkInDueOrderItem {
  id: string;
  order_number: string;
  guest_name: string;
  guest_phone: string | null;
  clean_notes: string;
  delivery_date: string;
  status: string;
  payment_status: string;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  invoice_id: string | null;
}

export interface WalkInDueOrdersSummary {
  walkInCustomer: CustomerRecord | null;
  orders: WalkInDueOrderItem[];
  totalDue: number;
}

/**
 * Returns the single shared system "Walk-In / One-Time" customer record,
 * creating it automatically once if it does not exist yet.
 */
export async function getOrCreateWalkInCustomer(): Promise<ActionResponse<WalkInCustomerInfo>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) {
      return { success: false, error: "Authentication required." };
    }

    const admin = createAdminClient();

    // 1. Check if already exists
    const { data: existing } = await admin
      .from("customers")
      .select("id, contact_name, phone, address")
      .eq("phone", WALKIN_PHONE)
      .maybeSingle();

    if (existing?.id) {
      return {
        success: true,
        data: {
          id: existing.id,
          contact_name: existing.contact_name,
          phone: existing.phone,
          address: existing.address || "Walk-In / One-Time Order",
        },
      };
    }

    // 2. Create custody location for the system walk-in customer
    const { data: loc, error: locErr } = await admin
      .from("locations")
      .insert({
        type: "CUSTOMER",
        name: WALKIN_NAME,
        address: "Walk-In / One-Time Orders",
        is_active: true,
      })
      .select("id")
      .single();

    if (locErr || !loc?.id) {
      return { success: false, error: locErr?.message || "Could not create walk-in location." };
    }

    // 3. Create the single system customer record
    const { data: created, error: createErr } = await admin
      .from("customers")
      .insert({
        location_id: loc.id,
        customer_type: "B2C",
        contact_name: WALKIN_NAME,
        business_name: WALKIN_NAME,
        phone: WALKIN_PHONE,
        address: "Walk-In / One-Time Orders",
        credit_limit: 999999,
        max_jar_limit: 9999,
        payment_terms_days: 0,
        notes: "System account for one-time / walk-in orders.",
        is_active: true,
      })
      .select("id, contact_name, phone, address")
      .single();

    if (createErr || !created?.id) {
      return { success: false, error: createErr?.message || "Could not create walk-in customer." };
    }

    return {
      success: true,
      data: {
        id: created.id,
        contact_name: created.contact_name,
        phone: created.phone,
        address: created.address || "Walk-In / One-Time Orders",
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to initialize walk-in order customer.",
    };
  }
}

/**
 * Returns all unpaid / partially paid One-Time Walk-In orders (parsed with the
 * real guest name & phone) so they can be shown directly inside the Customers
 * page under "Due".
 */
export async function getWalkInDueOrders(): Promise<ActionResponse<WalkInDueOrdersSummary>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) {
      return { success: false, error: "Authentication required." };
    }

    const admin = createAdminClient();

    const { data: walkInCust, error: custErr } = await admin
      .from("customers")
      .select("*")
      .eq("phone", WALKIN_PHONE)
      .maybeSingle();

    if (custErr) {
      return { success: false, error: custErr.message };
    }
    if (!walkInCust?.id) {
      return {
        success: true,
        data: { walkInCustomer: null, orders: [], totalDue: 0 },
      };
    }

    const [ordersRes, invRes, payRes] = await Promise.all([
      admin
        .from("orders")
        .select("id, order_number, delivery_date, status, payment_status, total_amount, notes, created_at")
        .eq("customer_id", walkInCust.id)
        .neq("status", "CANCELLED")
        .in("payment_status", ["UNPAID", "PARTIALLY_PAID"])
        .order("delivery_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100),
      admin
        .from("invoices")
        .select("id, order_id, total_amount, amount_paid, balance_due, status")
        .eq("customer_id", walkInCust.id)
        .neq("status", "CANCELLED"),
      admin
        .from("customer_payments")
        .select("order_id, amount")
        .eq("customer_id", walkInCust.id)
        .not("order_id", "is", null),
    ]);

    if (ordersRes.error) {
      return { success: false, error: ordersRes.error.message };
    }

    const invoiceByOrderId = new Map<
      string,
      { id: string; amount_paid: number; balance_due: number }
    >();
    (invRes.data || []).forEach((inv) => {
      if (inv.order_id) {
        invoiceByOrderId.set(inv.order_id, {
          id: inv.id,
          amount_paid: Number(inv.amount_paid || 0),
          balance_due: Math.max(0, Number(inv.balance_due || 0)),
        });
      }
    });

    const paidByOrderId = new Map<string, number>();
    (payRes.data || []).forEach((p) => {
      if (p.order_id) {
        paidByOrderId.set(
          p.order_id,
          Math.round(((paidByOrderId.get(p.order_id) || 0) + Number(p.amount || 0)) * 100) / 100
        );
      }
    });

    const items: WalkInDueOrderItem[] = [];
    let totalDue = 0;

    for (const o of ordersRes.data || []) {
      const parsed = parseWalkInOrder(o.notes);
      const total = Number(o.total_amount || 0);
      const inv = invoiceByOrderId.get(o.id);
      const paidFromOrders = paidByOrderId.get(o.id) || 0;
      const paid = inv ? Math.max(inv.amount_paid, paidFromOrders) : paidFromOrders;
      const due = inv ? Math.min(inv.balance_due, Math.max(0, total - paid)) : Math.max(0, total - paid);
      if (due <= 0) continue;

      totalDue += due;
      items.push({
        id: o.id,
        order_number: o.order_number,
        guest_name: parsed.guestName || "Walk-In Guest",
        guest_phone: parsed.guestPhone,
        clean_notes: parsed.cleanNotes,
        delivery_date: o.delivery_date,
        status: o.status,
        payment_status: o.payment_status,
        total_amount: total,
        amount_paid: paid,
        balance_due: due,
        invoice_id: inv?.id || null,
      });
    }

    return {
      success: true,
      data: {
        walkInCustomer: walkInCust as CustomerRecord,
        orders: items,
        totalDue,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load one-time walk-in dues.",
    };
  }
}
