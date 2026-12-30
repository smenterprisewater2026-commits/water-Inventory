"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { getVerifiedUserId } from "@/lib/auth/verify-user";
import { ActionResponse } from "@/types/api.types";

async function requirePayrollAdmin(userId: string): Promise<{
  ok: boolean;
  error?: string;
  admin: ReturnType<typeof createAdminClient>;
}> {
  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  const role = (profile?.role || "").toLowerCase();
  if (role !== "admin" && role !== "accountant") {
    return { ok: false, error: "Only Admin or Accountant can manage payroll advances and payments.", admin };
  }
  return { ok: true, admin };
}

export interface WorkRates {
  jarDeliveryRate: number;
  pettyDeliveryRate: number;
  refillingRate: number;
}

export interface StaffWorkLogRow {
  id: string;
  staff_id: string;
  work_date: string;
  delivery_count: number; // Jar Delivery
  petty_delivery_count: number; // Petty Delivery
  refilling_count: number; // Refilling
  notes: string | null;
  updated_at: string;
}

export interface StaffPaymentRow {
  id: string;
  voucher_number: string;
  staff_id: string;
  payment_date: string;
  period_month: string;
  amount: number;
  advance_deducted: number;
  payment_method: string;
  notes: string | null;
  created_at: string;
}

export interface StaffAdvanceRow {
  id: string;
  staff_id: string;
  advance_date: string;
  amount: number;
  amount_deducted: number;
  remaining_amount: number;
  payment_method: string;
  is_settled: boolean;
  notes: string | null;
  created_at: string;
}

export interface StaffPayrollRow {
  staffId: string;
  fullName: string;
  phone: string;
  role: string;
  isActive: boolean;
  hasCustomRates: boolean;
  jarDeliveryRate: number;
  pettyDeliveryRate: number;
  refillingRate: number;
  rawJarDeliveryRate: number | null;
  rawPettyDeliveryRate: number | null;
  rawRefillingRate: number | null;
  jarDeliveryCount: number;
  pettyDeliveryCount: number;
  refillingCount: number;
  jarDeliveryEarned: number;
  pettyDeliveryEarned: number;
  refillingEarned: number;
  totalEarned: number;
  alreadyPaid: number;
  pendingAdvance: number;
  balanceToPay: number; // Signed: Earned - Paid - PendingAdvance (negative means staff owes advance)
  logs: StaffWorkLogRow[];
  payments: StaffPaymentRow[];
  advances: StaffAdvanceRow[];
}

export interface PayrollOverviewData {
  startDate: string;
  endDate: string;
  defaultRates: WorkRates;
  totalJarDeliveries: number;
  totalPettyDeliveries: number;
  totalRefillings: number;
  totalEarned: number;
  totalPaid: number;
  totalPendingAdvance: number;
  totalBalanceToPay: number;
  staffRows: StaffPayrollRow[];
}

export async function getDefaultWorkRates(): Promise<ActionResponse<WorkRates>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("business_settings")
      .select("default_delivery_rate, default_petty_delivery_rate, default_refilling_rate")
      .limit(1)
      .maybeSingle();

    if (error) return { success: false, error: error.message };

    return {
      success: true,
      data: {
        jarDeliveryRate: Number(data?.default_delivery_rate ?? 0),
        pettyDeliveryRate: Number(data?.default_petty_delivery_rate ?? 0),
        refillingRate: Number(data?.default_refilling_rate ?? 0),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load default rates.",
    };
  }
}

export async function updateDefaultWorkRates(
  rates: WorkRates
): Promise<ActionResponse<WorkRates>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const { data: settings } = await supabase
      .from("business_settings")
      .select("id")
      .limit(1)
      .maybeSingle();

    if (!settings?.id) {
      return { success: false, error: "Business settings record not found." };
    }

    const clean: WorkRates = {
      jarDeliveryRate: Math.max(0, Number(rates.jarDeliveryRate) || 0),
      pettyDeliveryRate: Math.max(0, Number(rates.pettyDeliveryRate) || 0),
      refillingRate: Math.max(0, Number(rates.refillingRate) || 0),
    };

    const { error } = await supabase
      .from("business_settings")
      .update({
        default_delivery_rate: clean.jarDeliveryRate,
        default_petty_delivery_rate: clean.pettyDeliveryRate,
        default_refilling_rate: clean.refillingRate,
      })
      .eq("id", settings.id);

    if (error) return { success: false, error: error.message };
    return { success: true, data: clean };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update default rates.",
    };
  }
}

export async function updateStaffWorkRates(input: {
  staffId: string;
  jarDeliveryRate: number | null;
  pettyDeliveryRate: number | null;
  refillingRate: number | null;
}): Promise<ActionResponse<boolean>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const cleanNum = (v: number | null) =>
      v === null || v === undefined || Number.isNaN(Number(v))
        ? null
        : Math.max(0, Number(v));

    const { error } = await supabase
      .from("profiles")
      .update({
        delivery_rate: cleanNum(input.jarDeliveryRate),
        petty_delivery_rate: cleanNum(input.pettyDeliveryRate),
        refilling_rate: cleanNum(input.refillingRate),
      })
      .eq("id", input.staffId);

    if (error) return { success: false, error: error.message };
    return { success: true, data: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to update staff rates.",
    };
  }
}

export async function getMyWorkLogForDate(
  workDate: string
): Promise<ActionResponse<{ log: StaffWorkLogRow | null; rates: WorkRates }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const [profileRes, settingsRes, logRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("delivery_rate, petty_delivery_rate, refilling_rate")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("business_settings")
        .select("default_delivery_rate, default_petty_delivery_rate, default_refilling_rate")
        .limit(1)
        .maybeSingle(),
      supabase
        .from("staff_work_logs")
        .select("*")
        .eq("staff_id", userId)
        .eq("work_date", workDate)
        .maybeSingle(),
    ]);

    const defJar = Number(settingsRes.data?.default_delivery_rate ?? 0);
    const defPetty = Number(settingsRes.data?.default_petty_delivery_rate ?? 0);
    const defRef = Number(settingsRes.data?.default_refilling_rate ?? 0);

    const rates: WorkRates = {
      jarDeliveryRate:
        profileRes.data?.delivery_rate !== null && profileRes.data?.delivery_rate !== undefined
          ? Number(profileRes.data.delivery_rate)
          : defJar,
      pettyDeliveryRate:
        profileRes.data?.petty_delivery_rate !== null && profileRes.data?.petty_delivery_rate !== undefined
          ? Number(profileRes.data.petty_delivery_rate)
          : defPetty,
      refillingRate:
        profileRes.data?.refilling_rate !== null && profileRes.data?.refilling_rate !== undefined
          ? Number(profileRes.data.refilling_rate)
          : defRef,
    };

    const log: StaffWorkLogRow | null = logRes.data
      ? {
          id: logRes.data.id,
          staff_id: logRes.data.staff_id,
          work_date: logRes.data.work_date,
          delivery_count: Number(logRes.data.delivery_count || 0),
          petty_delivery_count: Number(logRes.data.petty_delivery_count || 0),
          refilling_count: Number(logRes.data.refilling_count || 0),
          notes: logRes.data.notes || null,
          updated_at: logRes.data.updated_at,
        }
      : null;

    return { success: true, data: { log, rates } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load work log.",
    };
  }
}

export async function upsertStaffWorkLog(input: {
  staffId?: string;
  workDate: string;
  jarDeliveryCount: number;
  pettyDeliveryCount: number;
  refillingCount: number;
  supplierId?: string;
  notes?: string | null;
}): Promise<ActionResponse<StaffWorkLogRow>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const targetStaffId = input.staffId || userId;
    const deliveryCount = Math.max(0, Math.round(Number(input.jarDeliveryCount) || 0));
    const pettyDeliveryCount = Math.max(0, Math.round(Number(input.pettyDeliveryCount) || 0));
    const refillingCount = Math.max(0, Math.round(Number(input.refillingCount) || 0));

    const admin = createAdminClient();
    const { data: prev } = await admin
      .from("staff_work_logs")
      .select("id, delivery_count, petty_delivery_count, refilling_count, notes")
      .eq("staff_id", targetStaffId)
      .eq("work_date", input.workDate)
      .maybeSingle();

    const prevRefill = Number(prev?.refilling_count || 0);
    const refillDelta = refillingCount - prevRefill;

    const { data, error } = await supabase
      .from("staff_work_logs")
      .upsert(
        {
          staff_id: targetStaffId,
          work_date: input.workDate,
          delivery_count: deliveryCount,
          petty_delivery_count: pettyDeliveryCount,
          refilling_count: refillingCount,
          notes: input.notes?.trim() || null,
          created_by: userId,
        },
        { onConflict: "staff_id,work_date" }
      )
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    // If a vendor was chosen and refilling increased, also enroll the delta in that vendor's khata
    if (input.supplierId && refillDelta > 0) {
      try {
        const [{ data: sup }, { data: wh }, { data: jarProd }] = await Promise.all([
          admin.from("suppliers").select("id, name").eq("id", input.supplierId).maybeSingle(),
          admin
            .from("warehouses")
            .select("id, location_id")
            .order("is_default", { ascending: false })
            .limit(1)
            .maybeSingle(),
          admin
            .from("products")
            .select("id")
            .eq("is_active", true)
            .eq("is_reusable_jar", true)
            .neq("category", "EMPTY_JAR_ASSET")
            .not("name", "ilike", "%bisleri%")
            .limit(1)
            .maybeSingle(),
        ]);

        if (sup?.id && wh?.location_id && jarProd?.id) {
          const noteText = input.notes?.trim()
            ? `Jar fill-up from ${sup.name} • ${input.notes.trim()}`
            : `Jar fill-up from ${sup.name} (${refillDelta} jars) • Work Log ${input.workDate}`;

          await admin.from("jar_custody_movements").insert({
            product_id: jarProd.id,
            source_location_id: wh.location_id,
            destination_location_id: wh.location_id,
            condition_from: "EMPTY_CLEAN",
            condition_to: "FULL_USABLE",
            quantity: refillDelta,
            movement_type: "FILLING_CYCLE_CLEAN_TO_FULL",
            reference_type: "MANUAL_ADJUSTMENT",
            reference_id: sup.id,
            notes: noteText,
            created_by: targetStaffId,
          });
        }
      } catch {
        // Non-fatal — work log is already saved
      }
    }

    // Write explicit audit log when editing an existing work log entry
    if (prev?.id) {
      const changed =
        Number(prev.delivery_count || 0) !== deliveryCount ||
        Number(prev.petty_delivery_count || 0) !== pettyDeliveryCount ||
        prevRefill !== refillingCount ||
        (prev.notes || null) !== (input.notes?.trim() || null);
      if (changed) {
        try {
          await admin.from("audit_logs").insert({
            table_name: "staff_work_logs",
            record_id: data.id,
            action: "UPDATE",
            old_data: {
              work_date: input.workDate,
              delivery_count: Number(prev.delivery_count || 0),
              petty_delivery_count: Number(prev.petty_delivery_count || 0),
              refilling_count: prevRefill,
              notes: prev.notes,
            },
            new_data: {
              work_date: input.workDate,
              delivery_count: deliveryCount,
              petty_delivery_count: pettyDeliveryCount,
              refilling_count: refillingCount,
              supplier_id: input.supplierId || null,
              notes: input.notes?.trim() || null,
            },
            performed_by: userId,
          });
        } catch {
          // Non-fatal
        }
      }
    }

    return {
      success: true,
      data: {
        id: data.id,
        staff_id: data.staff_id,
        work_date: data.work_date,
        delivery_count: Number(data.delivery_count || 0),
        petty_delivery_count: Number(data.petty_delivery_count || 0),
        refilling_count: Number(data.refilling_count || 0),
        notes: data.notes || null,
        updated_at: data.updated_at,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to save work log.",
    };
  }
}

export async function getPayrollOverview(params: {
  startDate: string;
  endDate: string;
}): Promise<ActionResponse<PayrollOverviewData>> {
  try {
    const supabase = await createClient();
    const { startDate, endDate } = params;

    const [settingsRes, staffRes, logsRes, paymentsRes, advancesRes] = await Promise.all([
      supabase
        .from("business_settings")
        .select("default_delivery_rate, default_petty_delivery_rate, default_refilling_rate")
        .limit(1)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("id, full_name, phone, role, is_active, delivery_rate, petty_delivery_rate, refilling_rate")
        .order("full_name", { ascending: true }),
      supabase
        .from("staff_work_logs")
        .select("*")
        .gte("work_date", startDate)
        .lte("work_date", endDate)
        .order("work_date", { ascending: false }),
      supabase
        .from("salary_payments")
        .select(
          "id, voucher_number, staff_id, net_paid, amount_paid, advance_deducted, payment_method, payment_date, period_month, notes, created_at"
        )
        .gte("payment_date", startDate)
        .lte("payment_date", endDate)
        .order("payment_date", { ascending: false }),
      supabase
        .from("salary_advances")
        .select(
          "id, staff_id, amount, amount_deducted, payment_method, advance_date, is_settled, is_deducted, notes, reason, created_at"
        )
        .order("advance_date", { ascending: false }),
    ]);

    const defaultRates: WorkRates = {
      jarDeliveryRate: Number(settingsRes.data?.default_delivery_rate ?? 0),
      pettyDeliveryRate: Number(settingsRes.data?.default_petty_delivery_rate ?? 0),
      refillingRate: Number(settingsRes.data?.default_refilling_rate ?? 0),
    };

    const logs = (logsRes.data || []) as StaffWorkLogRow[];
    const payments = (paymentsRes.data || []) as Array<{
      id: string;
      voucher_number?: string;
      staff_id: string;
      net_paid?: number;
      amount_paid?: number;
      advance_deducted?: number;
      payment_method?: string;
      payment_date: string;
      period_month?: string;
      notes?: string | null;
      created_at?: string;
    }>;
    const rawAdvances = (advancesRes.data || []) as Array<{
      id: string;
      staff_id: string;
      amount: number;
      amount_deducted?: number;
      payment_method?: string;
      advance_date: string;
      is_settled?: boolean;
      is_deducted?: boolean;
      notes?: string | null;
      reason?: string | null;
      created_at?: string;
    }>;

    const staffRows: StaffPayrollRow[] = (staffRes.data || [])
      .filter((p) => p.role === "staff" || logs.some((l) => l.staff_id === p.id))
      .map((p) => {
        const myLogs = logs.filter((l) => l.staff_id === p.id);
        const myPayments: StaffPaymentRow[] = payments
          .filter((pay) => pay.staff_id === p.id)
          .map((pay) => ({
            id: pay.id,
            voucher_number: pay.voucher_number || "PAY",
            staff_id: pay.staff_id,
            payment_date: pay.payment_date,
            period_month: pay.period_month || pay.payment_date,
            amount: Number(pay.net_paid || pay.amount_paid || 0),
            advance_deducted: Number(pay.advance_deducted || 0),
            payment_method: pay.payment_method || "CASH",
            notes: pay.notes || null,
            created_at: pay.created_at || pay.payment_date,
          }));

        // Include ALL unsettled advances (even from prior dates) plus settled advances within period
        const myAdvances: StaffAdvanceRow[] = rawAdvances
          .filter((a) => {
            if (a.staff_id !== p.id) return false;
            const settled = Boolean(a.is_settled || a.is_deducted);
            if (!settled) return true;
            return a.advance_date >= startDate && a.advance_date <= endDate;
          })
          .map((a) => {
            const amt = Number(a.amount || 0);
            const ded = Number(a.amount_deducted || 0);
            const settled = Boolean(a.is_settled || a.is_deducted || ded >= amt);
            return {
              id: a.id,
              staff_id: a.staff_id,
              advance_date: a.advance_date,
              amount: amt,
              amount_deducted: ded,
              remaining_amount: settled ? 0 : Math.max(0, Math.round((amt - ded) * 100) / 100),
              payment_method: a.payment_method || "CASH",
              is_settled: settled,
              notes: a.notes || a.reason || null,
              created_at: a.created_at || a.advance_date,
            };
          });

        const jarDeliveryCount = myLogs.reduce((s, l) => s + Number(l.delivery_count || 0), 0);
        const pettyDeliveryCount = myLogs.reduce((s, l) => s + Number(l.petty_delivery_count || 0), 0);
        const refillingCount = myLogs.reduce((s, l) => s + Number(l.refilling_count || 0), 0);

        const rawJarDeliveryRate =
          p.delivery_rate !== null && p.delivery_rate !== undefined ? Number(p.delivery_rate) : null;
        const rawPettyDeliveryRate =
          p.petty_delivery_rate !== null && p.petty_delivery_rate !== undefined ? Number(p.petty_delivery_rate) : null;
        const rawRefillingRate =
          p.refilling_rate !== null && p.refilling_rate !== undefined ? Number(p.refilling_rate) : null;

        const jarDeliveryRate = rawJarDeliveryRate ?? defaultRates.jarDeliveryRate;
        const pettyDeliveryRate = rawPettyDeliveryRate ?? defaultRates.pettyDeliveryRate;
        const refillingRate = rawRefillingRate ?? defaultRates.refillingRate;

        const jarDeliveryEarned = Math.round(jarDeliveryCount * jarDeliveryRate * 100) / 100;
        const pettyDeliveryEarned = Math.round(pettyDeliveryCount * pettyDeliveryRate * 100) / 100;
        const refillingEarned = Math.round(refillingCount * refillingRate * 100) / 100;
        const totalEarned =
          Math.round((jarDeliveryEarned + pettyDeliveryEarned + refillingEarned) * 100) / 100;

        const alreadyPaid = myPayments.reduce((s, pay) => s + pay.amount, 0);
        const pendingAdvance = Math.round(
          myAdvances.reduce((s, a) => s + a.remaining_amount, 0) * 100
        ) / 100;

        // Signed balance: can go negative when staff took advance > earnings
        const balanceToPay =
          Math.round((totalEarned - alreadyPaid - pendingAdvance) * 100) / 100;

        return {
          staffId: p.id,
          fullName: p.full_name,
          phone: p.phone,
          role: p.role,
          isActive: Boolean(p.is_active),
          hasCustomRates:
            rawJarDeliveryRate !== null ||
            rawPettyDeliveryRate !== null ||
            rawRefillingRate !== null,
          jarDeliveryRate,
          pettyDeliveryRate,
          refillingRate,
          rawJarDeliveryRate,
          rawPettyDeliveryRate,
          rawRefillingRate,
          jarDeliveryCount,
          pettyDeliveryCount,
          refillingCount,
          jarDeliveryEarned,
          pettyDeliveryEarned,
          refillingEarned,
          totalEarned,
          alreadyPaid,
          pendingAdvance,
          balanceToPay,
          logs: myLogs,
          payments: myPayments,
          advances: myAdvances,
        };
      });

    return {
      success: true,
      data: {
        startDate,
        endDate,
        defaultRates,
        totalJarDeliveries: staffRows.reduce((s, r) => s + r.jarDeliveryCount, 0),
        totalPettyDeliveries: staffRows.reduce((s, r) => s + r.pettyDeliveryCount, 0),
        totalRefillings: staffRows.reduce((s, r) => s + r.refillingCount, 0),
        totalEarned: Math.round(staffRows.reduce((s, r) => s + r.totalEarned, 0) * 100) / 100,
        totalPaid: Math.round(staffRows.reduce((s, r) => s + r.alreadyPaid, 0) * 100) / 100,
        totalPendingAdvance:
          Math.round(staffRows.reduce((s, r) => s + r.pendingAdvance, 0) * 100) / 100,
        totalBalanceToPay:
          Math.round(staffRows.reduce((s, r) => s + r.balanceToPay, 0) * 100) / 100,
        staffRows,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to calculate payroll.",
    };
  }
}

export async function giveStaffAdvance(input: {
  staffId: string;
  amount: number;
  paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER";
  advanceDate: string;
  notes?: string;
}): Promise<ActionResponse<{ id: string }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const auth = await requirePayrollAdmin(userId);
    if (!auth.ok) return { success: false, error: auth.error || "Permission denied." };

    const amount = Math.round((Number(input.amount) || 0) * 100) / 100;
    if (amount <= 0) {
      return { success: false, error: "Advance amount must be greater than zero." };
    }

    const { data, error } = await auth.admin
      .from("salary_advances")
      .insert({
        staff_id: input.staffId,
        amount,
        payment_method: input.paymentMethod,
        advance_date: input.advanceDate,
        notes: input.notes?.trim() || "Salary advance",
        reason: input.notes?.trim() || "Salary advance",
        is_deducted: false,
        is_settled: false,
        amount_deducted: 0,
        created_by: userId,
      })
      .select("id")
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, data: { id: data.id } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to record advance.",
    };
  }
}

/**
 * Record cash/UPI returned by a staff member to pay back an open salary advance.
 * FIFO-settles open salary_advances rows and inserts an immutable ADVANCE_RETURN
 * entry in salary_payments so both the Admin Khata and Staff Salary Ledger show it.
 */
export async function returnStaffAdvance(input: {
  staffId: string;
  amount: number;
  paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER";
  returnDate: string;
  notes?: string;
}): Promise<ActionResponse<{ voucherNumber: string; returnedAmount: number; remainingAdvance: number }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const auth = await requirePayrollAdmin(userId);
    if (!auth.ok) return { success: false, error: auth.error || "Permission denied." };

    const returnAmount = Math.round((Number(input.amount) || 0) * 100) / 100;
    if (returnAmount <= 0) {
      return { success: false, error: "Return amount must be greater than zero." };
    }

    const { data: openAdvances, error: fetchErr } = await auth.admin
      .from("salary_advances")
      .select("id, amount, amount_deducted, advance_date")
      .eq("staff_id", input.staffId)
      .eq("is_settled", false)
      .order("advance_date", { ascending: true });

    if (fetchErr) return { success: false, error: fetchErr.message };

    const totalOpen = Math.round(
      (openAdvances || []).reduce((sum, adv) => {
        const openAmt = Math.max(0, Number(adv.amount || 0) - Number(adv.amount_deducted || 0));
        return sum + openAmt;
      }, 0) * 100
    ) / 100;

    if (totalOpen <= 0) {
      return { success: false, error: "This staff member has no open advance balance to return." };
    }
    if (returnAmount > totalOpen) {
      return {
        success: false,
        error: `Return amount (₹${returnAmount}) cannot exceed open advance (₹${totalOpen}).`,
      };
    }

    const voucher = `ADV-RET-${input.returnDate.replace(/-/g, "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    // Insert immutable ADVANCE_RETURN audit record (amount_paid = 0 so salary paid is unaffected)
    const { data: insertedRet, error: retErr } = await auth.admin
      .from("salary_payments")
      .insert({
        voucher_number: voucher,
        staff_id: input.staffId,
        period_month: "ADVANCE_RETURN",
        base_salary: 0,
        advance_deducted: returnAmount,
        other_deductions: 0,
        net_payable: 0,
        amount_paid: 0,
        net_paid: 0,
        payment_method: input.paymentMethod,
        payment_date: input.returnDate,
        notes: input.notes?.trim() || `Advance returned by staff (₹${returnAmount})`,
        created_by: userId,
      })
      .select("id")
      .single();

    if (retErr || !insertedRet?.id) {
      return { success: false, error: retErr?.message || "Failed to record advance return." };
    }

    // FIFO-settle open advances
    let remaining = returnAmount;
    for (const adv of openAdvances || []) {
      if (remaining <= 0) break;
      const advAmt = Number(adv.amount || 0);
      const alreadyDed = Number(adv.amount_deducted || 0);
      const openAmt = Math.max(0, Math.round((advAmt - alreadyDed) * 100) / 100);
      if (openAmt <= 0) continue;

      const apply = Math.min(remaining, openAmt);
      const newDed = Math.round((alreadyDed + apply) * 100) / 100;
      const fullySettled = newDed >= advAmt;

      await auth.admin
        .from("salary_advances")
        .update({
          amount_deducted: newDed,
          is_deducted: fullySettled,
          is_settled: fullySettled,
          deducted_in_payment_id: insertedRet.id,
        })
        .eq("id", adv.id);

      remaining = Math.round((remaining - apply) * 100) / 100;
    }

    return {
      success: true,
      data: {
        voucherNumber: voucher,
        returnedAmount: returnAmount,
        remainingAdvance: Math.max(0, Math.round((totalOpen - returnAmount) * 100) / 100),
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to record advance return.",
    };
  }
}

export async function payPieceRateSalary(input: {
  staffId: string;
  amount: number;
  deductAdvanceAmount?: number;
  periodLabel: string;
  paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER";
  paymentDate: string;
  notes?: string;
}): Promise<ActionResponse<{ voucherNumber: string; advanceDeducted: number }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const auth = await requirePayrollAdmin(userId);
    if (!auth.ok) return { success: false, error: auth.error || "Permission denied." };

    const amount = Math.round((Number(input.amount) || 0) * 100) / 100;
    if (amount <= 0) {
      return { success: false, error: "Payment amount must be greater than zero." };
    }

    const advanceToDeduct = Math.max(
      0,
      Math.round((Number(input.deductAdvanceAmount) || 0) * 100) / 100
    );
    const grossSalary = Math.round((amount + advanceToDeduct) * 100) / 100;

    const voucher = `PAY-${input.paymentDate.replace(/-/g, "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    const { data: insertedPay, error } = await auth.admin
      .from("salary_payments")
      .insert({
        voucher_number: voucher,
        staff_id: input.staffId,
        period_month: input.periodLabel,
        base_salary: grossSalary,
        advance_deducted: advanceToDeduct,
        other_deductions: 0,
        net_payable: amount,
        amount_paid: amount,
        net_paid: amount,
        payment_method: input.paymentMethod,
        payment_date: input.paymentDate,
        notes:
          input.notes ||
          (advanceToDeduct > 0
            ? `Piece-rate payout (${input.periodLabel}) • Advance ₹${advanceToDeduct} deducted`
            : `Piece-rate payout (${input.periodLabel})`),
        created_by: userId,
      })
      .select("id")
      .single();

    if (error) return { success: false, error: error.message };

    // FIFO-settle open salary_advances if any advance was deducted
    if (advanceToDeduct > 0 && insertedPay?.id) {
      const { data: openAdvances } = await auth.admin
        .from("salary_advances")
        .select("id, amount, amount_deducted")
        .eq("staff_id", input.staffId)
        .eq("is_settled", false)
        .order("advance_date", { ascending: true });

      let remaining = advanceToDeduct;
      for (const adv of openAdvances || []) {
        if (remaining <= 0) break;
        const advAmt = Number(adv.amount || 0);
        const alreadyDed = Number(adv.amount_deducted || 0);
        const openAmt = Math.max(0, Math.round((advAmt - alreadyDed) * 100) / 100);
        if (openAmt <= 0) continue;

        const apply = Math.min(remaining, openAmt);
        const newDed = Math.round((alreadyDed + apply) * 100) / 100;
        const fullySettled = newDed >= advAmt;

        await auth.admin
          .from("salary_advances")
          .update({
            amount_deducted: newDed,
            is_deducted: fullySettled,
            is_settled: fullySettled,
            deducted_in_payment_id: insertedPay.id,
          })
          .eq("id", adv.id);

        remaining = Math.round((remaining - apply) * 100) / 100;
      }
    }

    return {
      success: true,
      data: { voucherNumber: voucher, advanceDeducted: advanceToDeduct },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to record salary payment.",
    };
  }
}

/**
 * Returns ONLY the currently authenticated staff member's own piece-rate
 * payroll summary, rates, work logs, open advances, and payments for the
 * selected date range.
 */
export async function getMyPayrollLedger(params: {
  startDate: string;
  endDate: string;
}): Promise<ActionResponse<StaffPayrollRow>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const { createAdminClient } = await import("@/lib/supabase/server");
    const admin = createAdminClient();
    const { startDate, endDate } = params;

    const [settingsRes, profileRes, logsRes, paymentsRes, advancesRes] = await Promise.all([
      admin
        .from("business_settings")
        .select("default_delivery_rate, default_petty_delivery_rate, default_refilling_rate")
        .limit(1)
        .maybeSingle(),
      admin
        .from("profiles")
        .select("id, full_name, phone, role, is_active, delivery_rate, petty_delivery_rate, refilling_rate")
        .eq("id", userId)
        .single(),
      admin
        .from("staff_work_logs")
        .select("*")
        .eq("staff_id", userId)
        .gte("work_date", startDate)
        .lte("work_date", endDate)
        .order("work_date", { ascending: false }),
      admin
        .from("salary_payments")
        .select(
          "id, voucher_number, staff_id, net_paid, amount_paid, advance_deducted, payment_method, payment_date, period_month, notes, created_at"
        )
        .eq("staff_id", userId)
        .gte("payment_date", startDate)
        .lte("payment_date", endDate)
        .order("payment_date", { ascending: false }),
      admin
        .from("salary_advances")
        .select(
          "id, staff_id, amount, amount_deducted, payment_method, advance_date, is_settled, is_deducted, notes, reason, created_at"
        )
        .eq("staff_id", userId)
        .order("advance_date", { ascending: false }),
    ]);

    if (profileRes.error || !profileRes.data) {
      return { success: false, error: profileRes.error?.message || "Profile not found." };
    }

    const p = profileRes.data;
    const defJar = Number(settingsRes.data?.default_delivery_rate ?? 0);
    const defPetty = Number(settingsRes.data?.default_petty_delivery_rate ?? 0);
    const defRef = Number(settingsRes.data?.default_refilling_rate ?? 0);

    const rawJar = p.delivery_rate !== null && p.delivery_rate !== undefined ? Number(p.delivery_rate) : null;
    const rawPetty = p.petty_delivery_rate !== null && p.petty_delivery_rate !== undefined ? Number(p.petty_delivery_rate) : null;
    const rawRef = p.refilling_rate !== null && p.refilling_rate !== undefined ? Number(p.refilling_rate) : null;

    const jarDeliveryRate = rawJar ?? defJar;
    const pettyDeliveryRate = rawPetty ?? defPetty;
    const refillingRate = rawRef ?? defRef;

    const logs = (logsRes.data || []) as StaffWorkLogRow[];
    const payments: StaffPaymentRow[] = (paymentsRes.data || []).map((pay) => ({
      id: pay.id,
      voucher_number: pay.voucher_number || "PAY",
      staff_id: pay.staff_id,
      payment_date: pay.payment_date,
      period_month: pay.period_month || pay.payment_date,
      amount: Number(pay.net_paid || pay.amount_paid || 0),
      advance_deducted: Number(pay.advance_deducted || 0),
      payment_method: pay.payment_method || "CASH",
      notes: pay.notes || null,
      created_at: pay.created_at || pay.payment_date,
    }));

    const advances: StaffAdvanceRow[] = (advancesRes.data || [])
      .filter((a) => {
        const settled = Boolean(a.is_settled || a.is_deducted);
        if (!settled) return true;
        return a.advance_date >= startDate && a.advance_date <= endDate;
      })
      .map((a) => {
        const amt = Number(a.amount || 0);
        const ded = Number(a.amount_deducted || 0);
        const settled = Boolean(a.is_settled || a.is_deducted || ded >= amt);
        return {
          id: a.id,
          staff_id: a.staff_id,
          advance_date: a.advance_date,
          amount: amt,
          amount_deducted: ded,
          remaining_amount: settled ? 0 : Math.max(0, Math.round((amt - ded) * 100) / 100),
          payment_method: a.payment_method || "CASH",
          is_settled: settled,
          notes: a.notes || a.reason || null,
          created_at: a.created_at || a.advance_date,
        };
      });

    const jarDeliveryCount = logs.reduce((s, l) => s + Number(l.delivery_count || 0), 0);
    const pettyDeliveryCount = logs.reduce((s, l) => s + Number(l.petty_delivery_count || 0), 0);
    const refillingCount = logs.reduce((s, l) => s + Number(l.refilling_count || 0), 0);

    const jarDeliveryEarned = Math.round(jarDeliveryCount * jarDeliveryRate * 100) / 100;
    const pettyDeliveryEarned = Math.round(pettyDeliveryCount * pettyDeliveryRate * 100) / 100;
    const refillingEarned = Math.round(refillingCount * refillingRate * 100) / 100;
    const totalEarned =
      Math.round((jarDeliveryEarned + pettyDeliveryEarned + refillingEarned) * 100) / 100;

    const alreadyPaid = payments.reduce((s, pay) => s + pay.amount, 0);
    const pendingAdvance = Math.round(
      advances.reduce((s, a) => s + a.remaining_amount, 0) * 100
    ) / 100;
    const balanceToPay =
      Math.round((totalEarned - alreadyPaid - pendingAdvance) * 100) / 100;

    return {
      success: true,
      data: {
        staffId: p.id,
        fullName: p.full_name,
        phone: p.phone,
        role: p.role,
        isActive: Boolean(p.is_active),
        hasCustomRates: rawJar !== null || rawPetty !== null || rawRef !== null,
        jarDeliveryRate,
        pettyDeliveryRate,
        refillingRate,
        rawJarDeliveryRate: rawJar,
        rawPettyDeliveryRate: rawPetty,
        rawRefillingRate: rawRef,
        jarDeliveryCount,
        pettyDeliveryCount,
        refillingCount,
        jarDeliveryEarned,
        pettyDeliveryEarned,
        refillingEarned,
        totalEarned,
        alreadyPaid,
        pendingAdvance,
        balanceToPay,
        logs,
        payments,
        advances,
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to load salary ledger.",
    };
  }
}
