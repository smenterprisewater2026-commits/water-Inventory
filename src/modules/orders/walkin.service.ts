"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getVerifiedUserId } from "@/lib/auth/verify-user";
import { WALKIN_NAME, WALKIN_PHONE } from "@/lib/walkin";
import { ActionResponse } from "@/types/api.types";

export interface WalkInCustomerInfo {
  id: string;
  contact_name: string;
  phone: string;
  address: string;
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
