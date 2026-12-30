"use client";

import * as React from "react";
import {
  Truck,
  Package,
  Droplets,
  Calendar,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Banknote,
  Receipt,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/LoadingState";
import {
  getMyPayrollLedger,
  StaffPayrollRow,
} from "@/modules/worklogs/worklog.service";
import { formatCurrency } from "@/lib/utils";
import { getISTDateString } from "@/lib/ist";

type LedgerTab = "LEDGER" | "PAYMENTS" | "WORK";

function toIso(d: Date): string {
  return getISTDateString(d);
}

function formatPrettyDate(isoDate: string): string {
  const parts = (isoDate || "").split("-");
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function StaffSalaryLedgerView() {
  const todayStr = React.useMemo(() => toIso(new Date()), []);
  const monthStartStr = React.useMemo(() => {
    const d = new Date();
    return toIso(new Date(d.getFullYear(), d.getMonth(), 1));
  }, []);

  const [startDate, setStartDate] = React.useState(monthStartStr);
  const [endDate, setEndDate] = React.useState(todayStr);
  const [preset, setPreset] = React.useState<"TODAY" | "7D" | "MONTH" | "CUSTOM">("MONTH");
  const [ledger, setLedger] = React.useState<StaffPayrollRow | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<LedgerTab>("LEDGER");

  const loadLedger = React.useCallback(async (sDate: string, eDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getMyPayrollLedger({ startDate: sDate, endDate: eDate });
      if (!res.success || !res.data) {
        setError(res.error || "Failed to load salary ledger.");
        return;
      }
      setLedger(res.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load salary ledger.");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLedger(startDate, endDate);
  }, [startDate, endDate, loadLedger]);

  const applyPreset = (p: "TODAY" | "7D" | "MONTH") => {
    setPreset(p);
    const today = new Date();
    if (p === "TODAY") {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (p === "7D") {
      const d = new Date(today);
      d.setDate(today.getDate() - 6);
      setStartDate(toIso(d));
      setEndDate(todayStr);
    } else {
      setStartDate(monthStartStr);
      setEndDate(todayStr);
    }
  };

  const timeline = React.useMemo(() => {
    if (!ledger) return [];

    type Entry =
      | {
          kind: "WORK";
          id: string;
          date: string;
          sortKey: string;
          jarCount: number;
          pettyCount: number;
          refillCount: number;
          jarEarned: number;
          pettyEarned: number;
          refillEarned: number;
          amount: number;
          notes: string | null;
          runningBalance: number;
        }
      | {
          kind: "ADVANCE";
          id: string;
          date: string;
          sortKey: string;
          method: string;
          amount: number;
          remainingAmount: number;
          isSettled: boolean;
          notes: string | null;
          runningBalance: number;
        }
      | {
          kind: "PAYMENT";
          id: string;
          date: string;
          sortKey: string;
          voucher: string;
          method: string;
          amount: number;
          advanceDeducted: number;
          notes: string | null;
          runningBalance: number;
        };

    const raw: Entry[] = [];

    for (const log of ledger.logs) {
      const jarCount = Number(log.delivery_count || 0);
      const pettyCount = Number(log.petty_delivery_count || 0);
      const refillCount = Number(log.refilling_count || 0);
      const jarEarned = Math.round(jarCount * ledger.jarDeliveryRate * 100) / 100;
      const pettyEarned = Math.round(pettyCount * ledger.pettyDeliveryRate * 100) / 100;
      const refillEarned = Math.round(refillCount * ledger.refillingRate * 100) / 100;
      const total = Math.round((jarEarned + pettyEarned + refillEarned) * 100) / 100;

      raw.push({
        kind: "WORK",
        id: `w-${log.id}`,
        date: log.work_date,
        sortKey: `${log.work_date}-1-${log.updated_at || ""}`,
        jarCount,
        pettyCount,
        refillCount,
        jarEarned,
        pettyEarned,
        refillEarned,
        amount: total,
        notes: log.notes,
        runningBalance: 0,
      });
    }

    for (const adv of ledger.advances || []) {
      raw.push({
        kind: "ADVANCE",
        id: `a-${adv.id}`,
        date: adv.advance_date,
        sortKey: `${adv.advance_date}-2-${adv.created_at || ""}`,
        method: adv.payment_method,
        amount: adv.amount,
        remainingAmount: adv.remaining_amount,
        isSettled: adv.is_settled,
        notes: adv.notes,
        runningBalance: 0,
      });
    }

    for (const pay of ledger.payments) {
      raw.push({
        kind: "PAYMENT",
        id: `p-${pay.id}`,
        date: pay.payment_date,
        sortKey: `${pay.payment_date}-3-${pay.created_at || ""}`,
        voucher: pay.voucher_number,
        method: pay.payment_method,
        amount: pay.amount,
        advanceDeducted: pay.advance_deducted || 0,
        notes: pay.notes,
        runningBalance: 0,
      });
    }

    raw.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    let bal = 0;
    for (const item of raw) {
      if (item.kind === "WORK") bal = Math.round((bal + item.amount) * 100) / 100;
      else if (item.kind === "ADVANCE") bal = Math.round((bal - item.remainingAmount) * 100) / 100;
      else bal = Math.round((bal - item.amount) * 100) / 100;
      item.runningBalance = bal;
    }

    return raw.reverse();
  }, [ledger]);

  const workEntries = timeline.filter((e) => e.kind === "WORK");
  const paymentEntries = timeline.filter((e) => e.kind === "PAYMENT" || e.kind === "ADVANCE");
  const visibleEntries =
    tab === "WORK" ? workEntries : tab === "PAYMENTS" ? paymentEntries : timeline;

  const isNegative = (ledger?.balanceToPay ?? 0) < 0;

  if (loading && !ledger) {
    return (
      <LoadingState
        fullPage
        message="Loading your Salary Khata (বেতন খাতা লোড হচ্ছে)..."
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Two Date Range Filters (From -> To) */}
      <div className="rounded-2xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-[#1a2335] p-3 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-slate-900 dark:text-white">
            <BookOpen className="h-4 w-4 text-sky-600" />
            <span>Salary Khata &amp; Ledger (বেতন খাতা)</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadLedger(startDate, endDate)}
            disabled={loading}
            className="h-8 w-8 p-0 rounded-xl cursor-pointer"
            aria-label="Refresh salary ledger"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "TODAY", label: "Today" },
              { id: "7D", label: "7 Days" },
              { id: "MONTH", label: "This Month" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-black cursor-pointer transition-all ${
                preset === p.id
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-sky-50 dark:bg-slate-800 text-sky-800 dark:text-slate-300 border border-sky-200 dark:border-slate-700"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-0.5">
            <label className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-1">
              <Calendar className="h-3 w-3 text-sky-600" /> From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset("CUSTOM");
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="w-full h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-[#111827] px-2 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
          <div className="space-y-0.5">
            <label className="text-[10px] font-black uppercase text-slate-500 flex items-center gap-1">
              <Calendar className="h-3 w-3 text-sky-600" /> To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset("CUSTOM");
                setEndDate(e.target.value);
              }}
              className="w-full h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-[#111827] px-2 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {loading && !ledger ? (
        <div className="p-10 text-center text-xs font-bold text-slate-500 bg-white dark:bg-[#1a2335] rounded-2xl border border-border">
          Loading your salary khata...
        </div>
      ) : error ? (
        <div className="p-8 text-center text-xs font-bold text-rose-600 bg-white dark:bg-[#1a2335] rounded-2xl border border-rose-200">
          {error}
        </div>
      ) : ledger ? (
        <>
          {/* Rate Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2.5 py-1 rounded-xl bg-sky-600 text-white text-[11px] font-black shadow-xs">
              Jar: {formatCurrency(ledger.jarDeliveryRate)}/pc
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-amber-500 text-white text-[11px] font-black shadow-xs">
              Petty: {formatCurrency(ledger.pettyDeliveryRate)}/pc
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-[11px] font-black shadow-xs">
              Refill: {formatCurrency(ledger.refillingRate)}/pc
            </span>
          </div>

          {/* 4 Full-Color Summary Boxes */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-white">
            <div className="rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 p-3 shadow-sm">
              <span className="text-[10px] font-black uppercase text-sky-100 block">
                Earned (আয়)
              </span>
              <span className="text-lg font-black tabular-nums block mt-0.5">
                {formatCurrency(ledger.totalEarned)}
              </span>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 p-3 shadow-sm">
              <span className="text-[10px] font-black uppercase text-amber-100 block">
                Advance (অগ্রিম)
              </span>
              <span className="text-lg font-black tabular-nums block mt-0.5">
                {ledger.pendingAdvance > 0 ? `−${formatCurrency(ledger.pendingAdvance)}` : formatCurrency(0)}
              </span>
            </div>

            <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-3 shadow-sm">
              <span className="text-[10px] font-black uppercase text-emerald-100 block">
                Paid (পেয়েছেন)
              </span>
              <span className="text-lg font-black tabular-nums block mt-0.5">
                {formatCurrency(ledger.alreadyPaid)}
              </span>
            </div>

            <div
              className={`rounded-2xl p-3 shadow-sm bg-gradient-to-br ${
                isNegative
                  ? "from-rose-500 to-red-600"
                  : ledger.balanceToPay > 0
                  ? "from-indigo-500 to-purple-600"
                  : "from-slate-600 to-slate-700"
              }`}
            >
              <span className="text-[10px] font-black uppercase text-white/90 block">
                {isNegative ? "Adv Due (−)" : "Net Pay (বাকি)"}
              </span>
              <span className="text-lg font-black tabular-nums block mt-0.5">
                {isNegative
                  ? `−${formatCurrency(Math.abs(ledger.balanceToPay))}`
                  : formatCurrency(ledger.balanceToPay)}
              </span>
            </div>
          </div>

          {/* Calculation Breakdown */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1a2335] p-3 shadow-xs space-y-1.5 text-xs">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 pb-0.5">
              How Your Pay Is Calculated (হিসাবের বিবরণ)
            </div>
            <div className="flex justify-between items-center rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/50 px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-sky-900 dark:text-sky-200">
                <Truck className="h-3.5 w-3.5 text-sky-600" />
                Jar Delivery ({ledger.jarDeliveryCount} × {formatCurrency(ledger.jarDeliveryRate)})
              </span>
              <span className="font-black text-sky-700 dark:text-sky-300 tabular-nums">
                +{formatCurrency(ledger.jarDeliveryEarned)}
              </span>
            </div>
            <div className="flex justify-between items-center rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                <Package className="h-3.5 w-3.5 text-amber-600" />
                Petty Delivery ({ledger.pettyDeliveryCount} × {formatCurrency(ledger.pettyDeliveryRate)})
              </span>
              <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums">
                +{formatCurrency(ledger.pettyDeliveryEarned)}
              </span>
            </div>
            <div className="flex justify-between items-center rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 px-2.5 py-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                <Droplets className="h-3.5 w-3.5 text-emerald-600" />
                Refilling ({ledger.refillingCount} × {formatCurrency(ledger.refillingRate)})
              </span>
              <span className="font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                +{formatCurrency(ledger.refillingEarned)}
              </span>
            </div>
            {ledger.pendingAdvance > 0 && (
              <div className="flex justify-between items-center rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
                  <Banknote className="h-3.5 w-3.5 text-rose-600" />
                  Less: Open Advance
                </span>
                <span className="font-black text-rose-600 dark:text-rose-400 tabular-nums">
                  −{formatCurrency(ledger.pendingAdvance)}
                </span>
              </div>
            )}
          </div>

          {/* 3 Ledger Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-800">
            {[
              { id: "LEDGER" as const, label: "All Ledger", count: timeline.length },
              { id: "PAYMENTS" as const, label: "Payments", count: paymentEntries.length },
              { id: "WORK" as const, label: "Work Days", count: workEntries.length },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`py-2 px-1.5 rounded-xl text-[11px] font-black cursor-pointer flex items-center justify-center gap-1 ${
                  tab === t.id
                    ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <span className="truncate">{t.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[9px] font-black leading-none ${
                    tab === t.id ? "bg-white/25 text-white" : "bg-white dark:bg-slate-700"
                  }`}
                >
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          {/* Ledger Entries */}
          {visibleEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1a2335] p-8 text-center">
              <Receipt className="h-8 w-8 text-slate-400 mx-auto mb-1.5" />
              <p className="text-xs font-bold text-slate-500">
                No entries recorded between {startDate} and {endDate}.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleEntries.map((entry) => {
                if (entry.kind === "WORK") {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-sky-200 dark:border-sky-800/60 border-l-4 border-l-sky-500 bg-white dark:bg-[#1a2335] p-3 shadow-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 text-[10px] font-black">
                            <ArrowUpRight className="h-3 w-3" />
                            Work
                          </span>
                          <span className="text-xs font-black text-slate-900 dark:text-white">
                            {formatPrettyDate(entry.date)}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-black text-sky-700 dark:text-sky-300 tabular-nums">
                            +{formatCurrency(entry.amount)}
                          </div>
                          <div className="text-[9px] font-bold text-slate-400 tabular-nums">
                            Bal: {entry.runningBalance < 0 ? `−${formatCurrency(Math.abs(entry.runningBalance))}` : formatCurrency(entry.runningBalance)}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold">
                        <div className="rounded-lg bg-sky-50 dark:bg-sky-950/30 p-1.5 text-center">
                          <div className="text-sky-700 dark:text-sky-300">Jar: {entry.jarCount}</div>
                          <div className="text-slate-500 text-[9px] tabular-nums">
                            {formatCurrency(entry.jarEarned)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-1.5 text-center">
                          <div className="text-amber-700 dark:text-amber-300">Petty: {entry.pettyCount}</div>
                          <div className="text-slate-500 text-[9px] tabular-nums">
                            {formatCurrency(entry.pettyEarned)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-1.5 text-center">
                          <div className="text-emerald-700 dark:text-emerald-300">Refill: {entry.refillCount}</div>
                          <div className="text-slate-500 text-[9px] tabular-nums">
                            {formatCurrency(entry.refillEarned)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                if (entry.kind === "ADVANCE") {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-amber-300 dark:border-amber-700/70 border-l-4 border-l-amber-500 bg-white dark:bg-[#1a2335] p-3 shadow-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-black">
                            <Banknote className="h-3 w-3" />
                            Advance
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                              entry.isSettled
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-rose-100 text-rose-700"
                            }`}
                          >
                            {entry.isSettled ? "Deducted" : "Open"}
                          </span>
                        </div>
                        <div className="text-xs font-black text-slate-900 dark:text-white">
                          {formatPrettyDate(entry.date)} • {entry.method}
                        </div>
                        {entry.notes && (
                          <p className="text-[11px] text-slate-500 italic truncate">{entry.notes}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-black text-amber-600 dark:text-amber-400 tabular-nums">
                          −{formatCurrency(entry.amount)}
                        </div>
                        <div className="text-[9px] font-bold text-slate-400 tabular-nums">
                          Bal: {entry.runningBalance < 0 ? `−${formatCurrency(Math.abs(entry.runningBalance))}` : formatCurrency(entry.runningBalance)}
                        </div>
                      </div>
                    </div>
                  );
                }

                const isAdvanceReturn = entry.voucher?.startsWith("ADV-RET-");

                if (isAdvanceReturn) {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-teal-300 dark:border-teal-700/60 border-l-4 border-l-teal-500 bg-teal-50/50 dark:bg-teal-950/20 p-3 shadow-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300 text-[10px] font-black">
                            <ArrowDownLeft className="h-3 w-3" />
                            Advance Returned
                          </span>
                          <span className="text-xs font-black text-slate-900 dark:text-white">
                            {formatPrettyDate(entry.date)}
                          </span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-500">
                          <span className="font-mono">{entry.voucher}</span> • {entry.method}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-black text-teal-700 dark:text-teal-300 tabular-nums">
                          +{formatCurrency(entry.advanceDeducted)}
                        </div>
                        <div className="text-[9px] font-bold text-slate-400 tabular-nums">
                          Bal: {entry.runningBalance < 0 ? `−${formatCurrency(Math.abs(entry.runningBalance))}` : formatCurrency(entry.runningBalance)}
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 border-l-4 border-l-emerald-500 bg-white dark:bg-[#1a2335] p-3 shadow-xs flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-black">
                          <ArrowDownLeft className="h-3 w-3" />
                          Paid
                        </span>
                        <span className="text-xs font-black text-slate-900 dark:text-white">
                          {formatPrettyDate(entry.date)}
                        </span>
                      </div>
                      <div className="text-[10px] font-bold text-slate-500">
                        <span className="font-mono">{entry.voucher}</span> • {entry.method}
                        {entry.advanceDeducted > 0 && ` • Adv −${formatCurrency(entry.advanceDeducted)}`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                        −{formatCurrency(entry.amount)}
                      </div>
                      <div className="text-[9px] font-bold text-slate-400 tabular-nums">
                        Bal: {entry.runningBalance < 0 ? `−${formatCurrency(Math.abs(entry.runningBalance))}` : formatCurrency(entry.runningBalance)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
