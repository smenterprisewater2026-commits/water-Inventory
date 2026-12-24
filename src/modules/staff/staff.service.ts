"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getServerEnv } from "@/lib/supabase/env";
import { ActionResponse } from "@/types/api.types";
import { requireOwner, requireStaffPermission, getCurrentUser } from "@/lib/auth/server-auth";
import { formatErrorMessage } from "@/lib/utils";
import {
  StaffRecord,
  CreateStaffAccountInput,
  CreateStaffAccountSchema,
  UpdateStaffPermissionsInput,
  UpdateStaffPermissionsSchema,
  CreateOwnerAccountSchema,
  CreateOwnerAccountInput,
} from "./staff.schema";

/**
 * Create a new staff account (Owner Only)
 * - Provisions Supabase auth user securely using service-role via createAdminClient()
 * - Inserts corresponding profile record with role='staff' and configured permissions
 */
export async function createStaffAccount(
  input: CreateStaffAccountInput
): Promise<ActionResponse<StaffRecord>> {
  try {
    // 1. Enforce Owner privilege server-side
    await requireOwner();

    const validated = CreateStaffAccountSchema.parse(input);
    const adminSupabase = createAdminClient();

    // Auto-generate clean internal email if not provided
    const cleanPhoneDigits = validated.phone.replace(/\D/g, "");
    const staffEmail = validated.email?.trim() || `staff_${cleanPhoneDigits || Date.now()}@aquatrack.internal`;
    const staffPassword = validated.password?.trim() || `Staff@${validated.login_pin}#Safe`;

    let newUserId: string;

    // 2. Provision Supabase Auth User
    const { data: authData, error: authError } = await adminSupabase.auth.admin.createUser({
      email: staffEmail,
      password: staffPassword,
      email_confirm: true,
      app_metadata: {
        role: "staff",
      },
      user_metadata: {
        role: "staff",
        full_name: validated.full_name,
        phone: validated.phone,
        login_pin: validated.login_pin,
        can_pos: validated.can_pos,
        can_warehouse: validated.can_warehouse,
        can_manage_customers: validated.can_manage_customers,
        can_manage_orders: validated.can_manage_orders,
        can_deliveries: true,
        salary_amount: validated.salary_amount,
        salary_type: validated.salary_type,
      },
    });

    if (authError) {
      // If user with this email already exists, update their password and metadata
      const { data: usersList } = await adminSupabase.auth.admin.listUsers();
      const existingUser = usersList?.users?.find(
        (u) => u.email?.toLowerCase() === staffEmail.toLowerCase()
      );
      if (existingUser) {
        newUserId = existingUser.id;
        await adminSupabase.auth.admin.updateUserById(newUserId, {
          password: staffPassword,
          app_metadata: { role: "staff" },
          user_metadata: {
            role: "staff",
            full_name: validated.full_name,
            phone: validated.phone,
            login_pin: validated.login_pin,
          },
        });
      } else {
        return { success: false, error: authError.message || "Failed to create staff authentication user." };
      }
    } else if (authData.user) {
      newUserId = authData.user.id;
    } else {
      return { success: false, error: "Failed to create staff authentication user." };
    }

    // 3. Upsert profile with staff role, login_pin, and permissions
    const { data: profileData, error: profileError } = await adminSupabase
      .from("profiles")
      .upsert({
        id: newUserId,
        full_name: validated.full_name,
        phone: validated.phone,
        email: staffEmail,
        role: "staff", // Strictly hardcoded to prevent privilege escalation
        login_pin: validated.login_pin,
        is_active: true,
        can_pos: validated.can_pos,
        can_warehouse: validated.can_warehouse,
        can_manage_customers: validated.can_manage_customers,
        can_manage_orders: validated.can_manage_orders,
        can_deliveries: true,
        salary_amount: validated.salary_amount,
        salary_type: validated.salary_type,
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (profileError || !profileData) {
      return { success: false, error: profileError?.message || "Failed to create staff profile record." };
    }

    return {
      success: true,
      data: {
        ...(profileData as StaffRecord),
        email: staffEmail,
        login_pin: validated.login_pin,
      },
    };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to provision staff account.");
    return { success: false, error: message };
  }
}

/**
 * Retrieve all staff members (Owner only)
 */
export async function getStaffMembers(): Promise<ActionResponse<StaffRecord[]>> {
  try {
    await requireOwner();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: (data || []) as StaffRecord[] };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to retrieve staff.");
    return { success: false, error: message };
  }
}

/**
 * Retrieve active operational staff list for order/route assignment dropdowns.
 * Accessible to Owners and Staff with `can_manage_orders`; omits sensitive fields (PIN, salary, email).
 */
export async function getOperationalStaffList(): Promise<ActionResponse<StaffRecord[]>> {
  try {
    const context = await requireStaffPermission("canManageOrders");
    const env = getServerEnv();
    const dbClient =
      context.profile.role === "owner" || !env.isServerConfigured
        ? await createClient()
        : createAdminClient();

    const { data, error } = await dbClient
      .from("profiles")
      .select(
        "id, full_name, phone, role, avatar_url, is_active, can_pos, can_warehouse, can_manage_customers, can_manage_orders, created_at, updated_at"
      )
      .eq("is_active", true)
      .order("full_name", { ascending: true });

    if (error) {
      return { success: false, error: error.message };
    }

    const records: StaffRecord[] = (data || []).map((row) => ({
      id: row.id,
      full_name: row.full_name,
      phone: row.phone,
      role: row.role === "owner" ? "owner" : "staff",
      avatar_url: row.avatar_url,
      is_active: Boolean(row.is_active),
      can_pos: Boolean(row.can_pos),
      can_warehouse: Boolean(row.can_warehouse),
      can_manage_customers: Boolean(row.can_manage_customers),
      can_manage_orders: Boolean(row.can_manage_orders),
      salary_amount: 0,
      salary_type: "MONTHLY",
      created_at: row.created_at,
      updated_at: row.updated_at || row.created_at,
    }));

    return { success: true, data: records };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to retrieve active staff list.");
    return { success: false, error: message };
  }
}

/**
 * Retrieve current authenticated user's profile and modular permissions
 */
export async function getCurrentUserProfile(): Promise<ActionResponse<StaffRecord | null>> {
  try {
    const context = await getCurrentUser();
    if (!context) {
      return { success: false, error: "Not authenticated" };
    }

    const { user, profile } = context;

    return {
      success: true,
      data: {
        id: profile.id,
        full_name: profile.fullName,
        phone: profile.phone,
        role: profile.role,
        avatar_url: profile.avatarUrl,
        is_active: profile.isActive,
        can_pos: Boolean(profile.canPos),
        can_warehouse: Boolean(profile.canWarehouse),
        can_manage_customers: Boolean(profile.canManageCustomers),
        can_manage_orders: Boolean(profile.canManageOrders),
        salary_amount: profile.salaryAmount || 0,
        salary_type: profile.salaryType || "MONTHLY",
        created_at: profile.createdAt,
        updated_at: profile.createdAt,
        email: user.email ?? undefined,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to retrieve profile.";
    return { success: false, error: message };
  }
}

/**
 * Update modular permissions for a staff member (Owner only)
 */
export async function updateStaffPermissions(
  id: string,
  input: UpdateStaffPermissionsInput
): Promise<ActionResponse<StaffRecord>> {
  try {
    await requireOwner();
    const validated = UpdateStaffPermissionsSchema.parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("profiles")
      .update({
        can_pos: validated.can_pos,
        can_warehouse: validated.can_warehouse,
        can_manage_customers: validated.can_manage_customers,
        can_manage_orders: validated.can_manage_orders,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data as StaffRecord };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to update staff permissions.");
    return { success: false, error: message };
  }
}

/**
 * Update salary details for staff (Owner only)
 */
export async function updateStaffSalary(
  id: string,
  salaryAmount: number,
  salaryType: "MONTHLY" | "FIXED_PERIOD"
): Promise<ActionResponse<StaffRecord>> {
  try {
    await requireOwner();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({
        salary_amount: salaryAmount,
        salary_type: salaryType,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data as StaffRecord };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to update staff salary.");
    return { success: false, error: message };
  }
}

/**
 * Activate or deactivate a staff profile (Owner only)
 */
export async function toggleStaffStatus(
  id: string,
  isActive: boolean
): Promise<ActionResponse<StaffRecord>> {
  try {
    await requireOwner();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update({ is_active: isActive })
      .eq("id", id)
      .select("*")
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data as StaffRecord };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to update staff status.");
    return { success: false, error: message };
  }
}

/**
 * Retrieve active staff list for PIN login screen (No authentication required)
 */
export async function getActiveStaffListForLogin(): Promise<
  ActionResponse<Array<{ id: string; full_name: string; phone: string; avatar_url?: string | null }>>
> {
  try {
    const adminSupabase = createAdminClient();
    const { data, error } = await adminSupabase
      .from("profiles")
      .select("id, full_name, phone, avatar_url")
      .eq("role", "staff")
      .eq("is_active", true)
      .order("full_name", { ascending: true });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, data: data || [] };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to load staff list.");
    return { success: false, error: message };
  }
}

/**
 * Validate staff 6-digit PIN and return sign-in credentials for client auth
 */
export async function authenticateStaffWithPin(
  staffId: string,
  pin: string
): Promise<ActionResponse<{ email: string; password: string; staffName: string }>> {
  try {
    const adminSupabase = createAdminClient();
    const { data: profile, error } = await adminSupabase
      .from("profiles")
      .select("id, full_name, phone, role, is_active, login_pin, email")
      .eq("id", staffId)
      .maybeSingle();

    if (error || !profile) {
      return { success: false, error: "Staff account not found." };
    }

    if (profile.role !== "staff") {
      return { success: false, error: "PIN login is only allowed for staff accounts. Please use Admin Login." };
    }

    if (!profile.is_active) {
      return { success: false, error: "This staff account has been deactivated." };
    }

    if (!profile.login_pin || profile.login_pin.trim() !== pin.trim()) {
      return { success: false, error: "Incorrect 6-digit staff PIN. Please check and try again." };
    }

    // Direct in-memory fast credential resolution without slow external GoTrue API lookup
    const staffEmail = profile.email || `staff_${profile.phone.replace(/\D/g, "")}@aquatrack.internal`;
    const staffPassword = `Staff@${profile.login_pin}#Safe`;

    return {
      success: true,
      data: {
        email: staffEmail,
        password: staffPassword,
        staffName: profile.full_name,
      },
    };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Staff authentication failed.");
    return { success: false, error: message };
  }
}

/**
 * Update 6-digit PIN for a staff member (Owner only)
 */
export async function updateStaffPin(
  staffId: string,
  newPin: string
): Promise<ActionResponse<{ success: boolean }>> {
  try {
    await requireOwner();
    if (!/^\d{6}$/.test(newPin)) {
      return { success: false, error: "PIN must be exactly 6 numeric digits." };
    }
    const adminSupabase = createAdminClient();
    const { error } = await adminSupabase
      .from("profiles")
      .update({ login_pin: newPin, updated_at: new Date().toISOString() })
      .eq("id", staffId);

    if (error) {
      return { success: false, error: error.message };
    }

    await adminSupabase.auth.admin.updateUserById(staffId, {
      password: `Staff@${newPin}#Safe`,
      user_metadata: { login_pin: newPin },
    });

    return { success: true, data: { success: true } };
  } catch (err: unknown) {
    const message = formatErrorMessage(err, "Failed to update staff PIN.");
    return { success: false, error: message };
  }
}

/**
 * One-time bootstrap for the first owner account.
 * Public because no owner exists yet; restricted server-side to an empty system.
 */
export async function createFirstOwnerAccount(
  input: CreateOwnerAccountInput
): Promise<ActionResponse<{ id: string; email: string }>> {
  try {
    const validated = CreateOwnerAccountSchema.parse(input);
    const adminSupabase = createAdminClient();

    const { data: owners, error: ownerError } = await adminSupabase
      .from("profiles")
      .select("id")
      .eq("role", "owner")
      .limit(1);

    if (ownerError) {
      return {
        success: false,
        error: `Unable to verify initial setup state: ${ownerError.message || "database access denied"}. Ensure SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY is configured in Vercel.`,
      };
    }
    if (owners && owners.length > 0) {
      return { success: false, error: "An owner account already exists. Use the login or password reset flow." };
    }

    const { data: users, error: usersError } = await adminSupabase.auth.admin.listUsers();
    if (usersError) {
      return { success: false, error: "Unable to verify authentication setup state." };
    }
    if ((users?.users?.length ?? 0) > 0) {
      return { success: false, error: "Authentication users already exist, but no owner profile was found. Contact technical support before creating an owner." };
    }

    const email = validated.email.trim().toLowerCase();
    const { data, error } = await adminSupabase.auth.admin.createUser({
      email,
      password: validated.password,
      email_confirm: true,
      user_metadata: {
        role: "owner",
        full_name: validated.full_name.trim(),
        phone: validated.phone.trim(),
        can_pos: true,
        can_warehouse: true,
        can_manage_customers: true,
        can_manage_orders: true,
        can_deliveries: true,
        can_manage_suppliers: true,
        can_manage_expenses: true,
        can_manage_salaries: true,
      },
      app_metadata: { role: "owner" },
    });

    if (error || !data.user) {
      return { success: false, error: error?.message || "Failed to create the owner account." };
    }

    return { success: true, data: { id: data.user.id, email } };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to create owner account.",
    };
  }
}

/**
 * Permanently delete a staff account (Owner only)
 * - Removes associated profile and authentication user
 */
export async function deleteStaffAccount(id: string): Promise<ActionResponse<{ deleted: boolean }>> {
  try {
    await requireOwner();
    const adminSupabase = createAdminClient();

    const { data: staffProfile, error: profileError } = await adminSupabase
      .from("profiles")
      .select("id, role")
      .eq("id", id)
      .maybeSingle();

    if (profileError) {
      return { success: false, error: profileError.message };
    }
    if (!staffProfile) {
      return { success: false, error: "Staff account not found." };
    }
    if (staffProfile.role === "owner") {
      return { success: false, error: "The owner account cannot be deleted." };
    }

    // Clear nullable foreign-key references so staff without immutable posted
    // records (POS sales, salary payments, handovers, completed stops) can be deleted.
    const nullableReferences: Array<{ table: string; column: string }> = [
      { table: "orders", column: "assigned_staff_id" },
      { table: "orders", column: "created_by" },
      { table: "order_items", column: "authorized_by" },
      { table: "customer_payments", column: "collected_by_staff_id" },
      { table: "purchases", column: "created_by" },
      { table: "supplier_payments", column: "created_by" },
      { table: "expenses", column: "created_by" },
      { table: "salary_advances", column: "created_by" },
      { table: "salary_payments", column: "created_by" },
      { table: "cash_handovers", column: "verified_by" },
      { table: "financial_ledger", column: "created_by" },
      { table: "audit_logs", column: "performed_by" },
      { table: "stock_movements", column: "created_by" },
      { table: "jar_custody_movements", column: "created_by" },
    ];

    await Promise.all(
      nullableReferences.map(({ table, column }) =>
        adminSupabase.from(table).update({ [column]: null }).eq(column, id)
      )
    );

    // Delete the profile first: if delivery/order/payment history still
    // references it via NOT NULL FKs, PostgreSQL aborts here and the auth user is left intact.
    const { error: deleteProfileError } = await adminSupabase
      .from("profiles")
      .delete()
      .eq("id", id);

    if (deleteProfileError) {
      const isReferenced =
        deleteProfileError.code === "23503" ||
        /foreign key|violates/i.test(deleteProfileError.message);
      return {
        success: false,
        error: isReferenced
          ? "This staff member has delivery, order, or payment history and cannot be deleted. Deactivate the account instead."
          : deleteProfileError.message,
      };
    }

    const { error: authError } = await adminSupabase.auth.admin.deleteUser(id);
    if (authError) {
      return {
        success: false,
        error: `Profile removed, but the sign-in record could not be deleted: ${authError.message}`,
      };
    }

    return { success: true, data: { deleted: true } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to delete staff account.",
    };
  }
}
