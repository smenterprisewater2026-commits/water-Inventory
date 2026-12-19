"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth/server-auth";
import { ActionResponse } from "@/types/api.types";
import { formatErrorMessage } from "@/lib/utils";

/**
 * Owner-only full business data reset.
 * Resets stock, staff, customers, suppliers, orders, invoices, payments,
 * POS sales, expenses, salaries, and ledger to zero while keeping the owner
 * account, business settings, default warehouse, and product catalog SKUs.
 */
export async function resetDatabaseToZero(): Promise<
  ActionResponse<{ deletedStaffCount: number }>
> {
  try {
    await requireOwner();
    const supabase = await createClient();

    const { data, error } = await supabase.rpc("rpc_reset_business_data");
    if (error) {
      return { success: false, error: error.message };
    }

    const staffIds: string[] = Array.isArray(data?.deleted_staff_ids)
      ? data.deleted_staff_ids.filter((id: unknown): id is string => typeof id === "string")
      : [];

    if (staffIds.length > 0) {
      const adminSupabase = createAdminClient();
      await Promise.allSettled(
        staffIds.map((staffId) => adminSupabase.auth.admin.deleteUser(staffId))
      );
    }

    return {
      success: true,
      data: { deletedStaffCount: staffIds.length },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: formatErrorMessage(err, "Failed to reset database."),
    };
  }
}
