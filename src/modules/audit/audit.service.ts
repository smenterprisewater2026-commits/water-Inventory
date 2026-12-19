"use server";

import { createClient } from "@/lib/supabase/server";
import { requireOwner } from "@/lib/auth/server-auth";
import { ActionResponse } from "@/types/api.types";
import { formatErrorMessage } from "@/lib/utils";
import {
  AuditAction,
  AuditEventRecord,
  AuditTrailPayload,
  MODULE_LABELS,
  buildAuditSummary,
  computeFieldDiffs,
} from "./audit.types";

interface AuditLogDbRow {
  id: string;
  table_name: string;
  record_id: string;
  action: AuditAction;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  performed_by: string | null;
  created_at: string;
  actor?: { full_name?: string | null; role?: string | null; email?: string | null } | null;
}

/**
 * Fetch comprehensive Audit Trail events (Owner only).
 * Reads automatic trigger-captured events from public.audit_logs, and when
 * audit_logs is still sparse, also supplements with recent live activity from
 * orders, customers, payments, expenses, stock movements, and POS sales so the
 * owner always has a complete view of recent activity.
 */
export async function getAuditTrail(limit = 200): Promise<ActionResponse<AuditTrailPayload>> {
  try {
    await requireOwner();
    const supabase = await createClient();
    const safeLimit = Math.min(500, Math.max(20, limit));

    const { data: auditRows, error: auditErr } = await supabase
      .from("audit_logs")
      .select(
        `
        id,
        table_name,
        record_id,
        action,
        old_data,
        new_data,
        performed_by,
        created_at,
        actor:profiles!audit_logs_performed_by_fkey(full_name, role, email)
      `
      )
      .order("created_at", { ascending: false })
      .limit(safeLimit);

    if (auditErr) {
      return { success: false, error: auditErr.message };
    }

    const events: AuditEventRecord[] = ((auditRows || []) as unknown as AuditLogDbRow[]).map(
      (row) => {
        const diffs = computeFieldDiffs(row.old_data, row.new_data);
        const summary = buildAuditSummary(
          row.table_name,
          row.action,
          row.old_data,
          row.new_data,
          diffs
        );
        return {
          id: row.id,
          table_name: row.table_name,
          module_label: MODULE_LABELS[row.table_name] || row.table_name,
          action: row.action,
          record_id: row.record_id,
          summary,
          actor_name: row.actor?.full_name || row.actor?.email || "System",
          actor_role: row.actor?.role || "system",
          old_data: row.old_data,
          new_data: row.new_data,
          changed_fields: diffs,
          created_at: row.created_at,
          source: "AUDIT_LOG",
        };
      }
    );

    // Track already-logged (table, record_id) pairs so we don't duplicate entries
    const seenKeys = new Set(events.map((e) => `${e.table_name}:${e.record_id}`));

    // Backfill recent historical activity created before triggers were enabled
    if (events.length < 100) {
      const [ordersRes, customersRes, paymentsRes, expensesRes, movementsRes, posRes] =
        await Promise.all([
          supabase
            .from("orders")
            .select("id, order_number, total_amount, status, delivery_date, payment_status, created_at")
            .order("created_at", { ascending: false })
            .limit(30),
          supabase
            .from("customers")
            .select("id, contact_name, business_name, phone, customer_type, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
          supabase
            .from("customer_payments")
            .select("id, payment_number, amount, payment_method, payment_date, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
          supabase
            .from("expenses")
            .select("id, voucher_number, category, amount, description, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
          supabase
            .from("stock_movements")
            .select("id, movement_type, quantity, notes, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
          supabase
            .from("pos_sales")
            .select("id, receipt_number, total_amount, payment_method, created_at")
            .order("created_at", { ascending: false })
            .limit(20),
        ]);

      const pushFallback = (
        table: string,
        rows: Array<Record<string, unknown>> | null | undefined
      ) => {
        if (!rows) return;
        for (const r of rows) {
          const rid = String(r.id || "");
          if (!rid || seenKeys.has(`${table}:${rid}`)) continue;
          seenKeys.add(`${table}:${rid}`);
          events.push({
            id: `live-${table}-${rid}`,
            table_name: table,
            module_label: MODULE_LABELS[table] || table,
            action: "INSERT",
            record_id: rid,
            summary: buildAuditSummary(table, "INSERT", null, r, []),
            actor_name: "System Record",
            actor_role: "system",
            old_data: null,
            new_data: r,
            changed_fields: [],
            created_at: String(r.created_at || new Date().toISOString()),
            source: "LIVE_RECORD",
          });
        }
      };

      pushFallback("orders", ordersRes.data as Array<Record<string, unknown>> | null);
      pushFallback("customers", customersRes.data as Array<Record<string, unknown>> | null);
      pushFallback("customer_payments", paymentsRes.data as Array<Record<string, unknown>> | null);
      pushFallback("expenses", expensesRes.data as Array<Record<string, unknown>> | null);
      pushFallback("stock_movements", movementsRes.data as Array<Record<string, unknown>> | null);
      pushFallback("pos_sales", posRes.data as Array<Record<string, unknown>> | null);

      events.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }

    const todayStr = new Date().toISOString().split("T")[0];
    const actors = new Set<string>();
    let today = 0;
    let inserts = 0;
    let updates = 0;
    let deletes = 0;

    for (const ev of events) {
      if (ev.created_at.startsWith(todayStr)) today += 1;
      if (ev.action === "INSERT") inserts += 1;
      else if (ev.action === "UPDATE" || ev.action === "DISPATCH") updates += 1;
      else deletes += 1;
      if (ev.actor_name && ev.actor_name !== "System" && ev.actor_name !== "System Record") {
        actors.add(ev.actor_name);
      }
    }

    return {
      success: true,
      data: {
        events,
        stats: {
          total: events.length,
          today,
          inserts,
          updates,
          deletes,
          uniqueActors: actors.size,
        },
      },
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: formatErrorMessage(err, "Failed to load audit trail."),
    };
  }
}
