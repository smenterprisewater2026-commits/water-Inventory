"use server";

import { createClient } from "@/lib/supabase/server";
import { getVerifiedUserId } from "@/lib/auth/verify-user";
import { ActionResponse } from "@/types/api.types";

export interface WorkRates {
  deliveryRate: number;
  refillingRate: number;
  transportRate: number;
}

export interface StaffWorkLogRow {
  id: string;
  staff_id: string;
  work_date: string;
  delivery_count: number;
  refilling_count: number;
  transport_count: number;
  notes: string | null;
  updated_at: string;
}

export interface StaffPayrollRow {
  staffId: string;
  fullName: string;
  phone: string;
  role: string;
  isActive: boolean;
  hasCustomRates: boolean;
  deliveryRate: number;
  refillingRate: number;
  transportRate: number;
  rawDeliveryRate: number | null;
  rawRefillingRate: number | null;
  rawTransportRate: number | null;
  deliveryCount: number;
  refillingCount: number;
  transportCount: number;
  deliveryEarned: number;
  refillingEarned: number;
  transportEarned: number;
  totalEarned: number;
  alreadyPaid: number;
  balanceToPay: number;
  logs: StaffWorkLogRow[];
}

export interface PayrollOverviewData {
  startDate: string;
  endDate: string;
  defaultRates: WorkRates;
  totalDeliveries: number;
  totalRefillings: number;
  totalTransports: number;
  totalEarned: number;
  totalPaid: number;
  totalBalanceToPay: number;
  staffRows: StaffPayrollRow[];
}

export async function getDefaultWorkRates(): Promise<ActionResponse<WorkRates>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("business_settings")
      .select("default_delivery_rate, default_refilling_rate, default_transport_rate")
      .limit(1)
      .maybeSingle();

    if (error) {
      return { success: false, error: error.message };
    }

    return {
      success: true,
      data: {
        deliveryRate: Number(data?.default_delivery_rate ?? 5),
        refillingRate: Number(data?.default_refilling_rate ?? 10),
        transportRate: Number(data?.default_transport_rate ?? 12),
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
      deliveryRate: Math.max(0, Number(rates.deliveryRate) || 0),
      refillingRate: Math.max(0, Number(rates.refillingRate) || 0),
      transportRate: Math.max(0, Number(rates.transportRate) || 0),
    };

    const { error } = await supabase
      .from("business_settings")
      .update({
        default_delivery_rate: clean.deliveryRate,
        default_refilling_rate: clean.refillingRate,
        default_transport_rate: clean.transportRate,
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
  deliveryRate: number | null;
  refillingRate: number | null;
  transportRate: number | null;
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
        delivery_rate: cleanNum(input.deliveryRate),
        refilling_rate: cleanNum(input.refillingRate),
        transport_rate: cleanNum(input.transportRate),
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
        .select("delivery_rate, refilling_rate, transport_rate")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("business_settings")
        .select("default_delivery_rate, default_refilling_rate, default_transport_rate")
        .limit(1)
        .maybeSingle(),
      supabase
        .from("staff_work_logs")
        .select("*")
        .eq("staff_id", userId)
        .eq("work_date", workDate)
        .maybeSingle(),
    ]);

    const defDelivery = Number(settingsRes.data?.default_delivery_rate ?? 5);
    const defRefilling = Number(settingsRes.data?.default_refilling_rate ?? 10);
    const defTransport = Number(settingsRes.data?.default_transport_rate ?? 12);

    const rates: WorkRates = {
      deliveryRate:
        profileRes.data?.delivery_rate !== null && profileRes.data?.delivery_rate !== undefined
          ? Number(profileRes.data.delivery_rate)
          : defDelivery,
      refillingRate:
        profileRes.data?.refilling_rate !== null && profileRes.data?.refilling_rate !== undefined
          ? Number(profileRes.data.refilling_rate)
          : defRefilling,
      transportRate:
        profileRes.data?.transport_rate !== null && profileRes.data?.transport_rate !== undefined
          ? Number(profileRes.data.transport_rate)
          : defTransport,
    };

    const log: StaffWorkLogRow | null = logRes.data
      ? {
          id: logRes.data.id,
          staff_id: logRes.data.staff_id,
          work_date: logRes.data.work_date,
          delivery_count: Number(logRes.data.delivery_count || 0),
          refilling_count: Number(logRes.data.refilling_count || 0),
          transport_count: Number(logRes.data.transport_count || 0),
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
  deliveryCount: number;
  refillingCount: number;
  transportCount: number;
  notes?: string | null;
}): Promise<ActionResponse<StaffWorkLogRow>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const targetStaffId = input.staffId || userId;
    const deliveryCount = Math.max(0, Math.round(Number(input.deliveryCount) || 0));
    const refillingCount = Math.max(0, Math.round(Number(input.refillingCount) || 0));
    const transportCount = Math.max(0, Math.round(Number(input.transportCount) || 0));

    const { data, error } = await supabase
      .from("staff_work_logs")
      .upsert(
        {
          staff_id: targetStaffId,
          work_date: input.workDate,
          delivery_count: deliveryCount,
          refilling_count: refillingCount,
          transport_count: transportCount,
          notes: input.notes?.trim() || null,
          created_by: userId,
        },
        { onConflict: "staff_id,work_date" }
      )
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    return {
      success: true,
      data: {
        id: data.id,
        staff_id: data.staff_id,
        work_date: data.work_date,
        delivery_count: Number(data.delivery_count || 0),
        refilling_count: Number(data.refilling_count || 0),
        transport_count: Number(data.transport_count || 0),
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

    const [settingsRes, staffRes, logsRes, paymentsRes] = await Promise.all([
      supabase
        .from("business_settings")
        .select("default_delivery_rate, default_refilling_rate, default_transport_rate")
        .limit(1)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("id, full_name, phone, role, is_active, delivery_rate, refilling_rate, transport_rate")
        .order("full_name", { ascending: true }),
      supabase
        .from("staff_work_logs")
        .select("*")
        .gte("work_date", startDate)
        .lte("work_date", endDate)
        .order("work_date", { ascending: false }),
      supabase
        .from("salary_payments")
        .select("staff_id, net_paid, amount_paid, payment_date")
        .gte("payment_date", startDate)
        .lte("payment_date", endDate),
    ]);

    const defaultRates: WorkRates = {
      deliveryRate: Number(settingsRes.data?.default_delivery_rate ?? 5),
      refillingRate: Number(settingsRes.data?.default_refilling_rate ?? 10),
      transportRate: Number(settingsRes.data?.default_transport_rate ?? 12),
    };

    const logs = (logsRes.data || []) as StaffWorkLogRow[];
    const payments = (paymentsRes.data || []) as Array<{
      staff_id: string;
      net_paid?: number;
      amount_paid?: number;
    }>;

    const staffRows: StaffPayrollRow[] = (staffRes.data || [])
      .filter((p) => p.role === "staff" || logs.some((l) => l.staff_id === p.id))
      .map((p) => {
        const myLogs = logs.filter((l) => l.staff_id === p.id);
        const deliveryCount = myLogs.reduce((s, l) => s + Number(l.delivery_count || 0), 0);
        const refillingCount = myLogs.reduce((s, l) => s + Number(l.refilling_count || 0), 0);
        const transportCount = myLogs.reduce((s, l) => s + Number(l.transport_count || 0), 0);

        const rawDeliveryRate =
          p.delivery_rate !== null && p.delivery_rate !== undefined ? Number(p.delivery_rate) : null;
        const rawRefillingRate =
          p.refilling_rate !== null && p.refilling_rate !== undefined ? Number(p.refilling_rate) : null;
        const rawTransportRate =
          p.transport_rate !== null && p.transport_rate !== undefined ? Number(p.transport_rate) : null;

        const deliveryRate = rawDeliveryRate ?? defaultRates.deliveryRate;
        const refillingRate = rawRefillingRate ?? defaultRates.refillingRate;
        const transportRate = rawTransportRate ?? defaultRates.transportRate;

        const deliveryEarned = Math.round(deliveryCount * deliveryRate * 100) / 100;
        const refillingEarned = Math.round(refillingCount * refillingRate * 100) / 100;
        const transportEarned = Math.round(transportCount * transportRate * 100) / 100;
        const totalEarned = Math.round((deliveryEarned + refillingEarned + transportEarned) * 100) / 100;

        const alreadyPaid = payments
          .filter((pay) => pay.staff_id === p.id)
          .reduce((s, pay) => s + Number(pay.net_paid || pay.amount_paid || 0), 0);

        const balanceToPay = Math.max(0, Math.round((totalEarned - alreadyPaid) * 100) / 100);

        return {
          staffId: p.id,
          fullName: p.full_name,
          phone: p.phone,
          role: p.role,
          isActive: Boolean(p.is_active),
          hasCustomRates:
            rawDeliveryRate !== null || rawRefillingRate !== null || rawTransportRate !== null,
          deliveryRate,
          refillingRate,
          transportRate,
          rawDeliveryRate,
          rawRefillingRate,
          rawTransportRate,
          deliveryCount,
          refillingCount,
          transportCount,
          deliveryEarned,
          refillingEarned,
          transportEarned,
          totalEarned,
          alreadyPaid,
          balanceToPay,
          logs: myLogs,
        };
      });

    return {
      success: true,
      data: {
        startDate,
        endDate,
        defaultRates,
        totalDeliveries: staffRows.reduce((s, r) => s + r.deliveryCount, 0),
        totalRefillings: staffRows.reduce((s, r) => s + r.refillingCount, 0),
        totalTransports: staffRows.reduce((s, r) => s + r.transportCount, 0),
        totalEarned: Math.round(staffRows.reduce((s, r) => s + r.totalEarned, 0) * 100) / 100,
        totalPaid: Math.round(staffRows.reduce((s, r) => s + r.alreadyPaid, 0) * 100) / 100,
        totalBalanceToPay: Math.round(staffRows.reduce((s, r) => s + r.balanceToPay, 0) * 100) / 100,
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

export async function payPieceRateSalary(input: {
  staffId: string;
  amount: number;
  periodLabel: string;
  paymentMethod: "CASH" | "UPI" | "BANK_TRANSFER";
  paymentDate: string;
  notes?: string;
}): Promise<ActionResponse<{ voucherNumber: string }>> {
  try {
    const supabase = await createClient();
    const userId = await getVerifiedUserId(supabase);
    if (!userId) return { success: false, error: "Authentication required." };

    const amount = Math.round((Number(input.amount) || 0) * 100) / 100;
    if (amount <= 0) {
      return { success: false, error: "Payment amount must be greater than zero." };
    }

    const voucher = `PAY-${input.paymentDate.replace(/-/g, "")}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    const { error } = await supabase.from("salary_payments").insert({
      voucher_number: voucher,
      staff_id: input.staffId,
      period_month: input.periodLabel,
      base_salary: amount,
      advance_deducted: 0,
      other_deductions: 0,
      net_payable: amount,
      amount_paid: amount,
      net_paid: amount,
      payment_method: input.paymentMethod,
      payment_date: input.paymentDate,
      notes: input.notes || `Piece-rate payout (${input.periodLabel})`,
      created_by: userId,
    });

    if (error) return { success: false, error: error.message };
    return { success: true, data: { voucherNumber: voucher } };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to record salary payment.",
    };
  }
}
