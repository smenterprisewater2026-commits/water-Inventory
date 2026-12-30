"use client";

import * as React from "react";
import {
  BookOpen,
  Truck,
  Package,
  Droplets,
  Wallet,
  Calendar,
  Plus,
  Pencil,
  Phone,
  X,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
  Banknote,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StaffPayrollRow } from "@/modules/worklogs/worklog.service";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scroll-lock";
import { formatCurrency } from "@/lib/utils";

type KhataTab = "LEDGER" | "PAYMENTS" | "WORK";

interface StaffKhataModalProps {
  staff: StaffPayrollRow | null;
  startDate: string;
  endDate: string;
  onClose: () => void;
  onLogWork: (staff: StaffPayrollRow, date?: string) => void;
  onEditRates: (staff: StaffPayrollRow) => void;
  onGiveAdvance: (staff: StaffPayrollRow) => void;
  onPay: (staff: StaffPayrollRow) => void;
}

function formatPrettyDate(isoDate: string): string {
  const parts = isoDate.split("-");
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

export function StaffKhataModal({
  staff,
  startDate,
  endDate,
  onClose,
  onLogWork,
  onEditRates,
  onGiveAdvance,
  onPay,
}: StaffKhataModalProps) {
  const [tab, setTab] = React.useState<KhataTab>("LEDGER");

  React.useEffect(() => {
    if (!staff) return;
    setTab("LEDGER");
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, [staff]);

  const timeline = React.useMemo(() => {
    if (!staff) return [];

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
          amountDeducted: number;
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
          period: string;
          amount: number;
          advanceDeducted: number;
          notes: string | null;
          runningBalance: number;
        };

    const raw: Entry[] = [];

    for (const log of staff.logs) {
      const jarCount = Number(log.delivery_count || 0);
      const pettyCount = Number(log.petty_delivery_count || 0);
      const refillCount = Number(log.refilling_count || 0);
      const jarEarned = Math.round(jarCount * staff.jarDeliveryRate * 100) / 100;
      const pettyEarned = Math.round(pettyCount * staff.pettyDeliveryRate * 100) / 100;
      const refillEarned = Math.round(refillCount * staff.refillingRate * 100) / 100;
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

    for (const adv of staff.advances || []) {
      raw.push({
        kind: "ADVANCE",
        id: `a-${adv.id}`,
        date: adv.advance_date,
        sortKey: `${adv.advance_date}-2-${adv.created_at || ""}`,
        method: adv.payment_method,
        amount: adv.amount,
        amountDeducted: adv.amount_deducted,
        remainingAmount: adv.remaining_amount,
        isSettled: adv.is_settled,
        notes: adv.notes,
        runningBalance: 0,
      });
    }

    for (const pay of staff.payments) {
      raw.push({
        kind: "PAYMENT",
        id: `p-${pay.id}`,
        date: pay.payment_date,
        sortKey: `${pay.payment_date}-3-${pay.created_at || ""}`,
        voucher: pay.voucher_number,
        method: pay.payment_method,
        period: pay.period_month,
        amount: pay.amount,
        advanceDeducted: pay.advance_deducted || 0,
        notes: pay.notes,
        runningBalance: 0,
      });
    }

    // Calculate running balance chronologically (oldest -> newest)
    raw.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    let bal = 0;
    for (const item of raw) {
      if (item.kind === "WORK") {
        bal = Math.round((bal + item.amount) * 100) / 100;
      } else if (item.kind === "ADVANCE") {
        // Deduct only remaining unsettled part here so settled advances aren't double-counted against payment
        bal = Math.round((bal - item.remainingAmount) * 100) / 100;
      } else {
        bal = Math.round((bal - item.amount) * 100) / 100;
      }
      item.runningBalance = bal;
    }

    // Display newest first like Customer Khata
    return raw.reverse();
  }, [staff]);

  if (!staff) return null;

  const workEntries = timeline.filter((e) => e.kind === "WORK");
  const paymentAndAdvanceEntries = timeline.filter(
    (e) => e.kind === "PAYMENT" || e.kind === "ADVANCE"
  );
  const visibleEntries =
    tab === "WORK"
      ? workEntries
      : tab === "PAYMENTS"
      ? paymentAndAdvanceEntries
      : timeline;

  const periodText =
    startDate === endDate
      ? formatPrettyDate(startDate)
      : `${formatPrettyDate(startDate)} → ${formatPrettyDate(endDate)}`;

  const isNegativeBal = staff.balanceToPay < 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-3xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1. Sky -> Blue -> Indigo Header */}
        <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 p-4 text-white shrink-0">
          <div className="w-10 h-1 bg-white/40 rounded-full mx-auto mb-2 sm:hidden" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black mb-1">
                <BookOpen className="h-3 w-3" />
                <span>স্টাফ খাতা (Staff Payroll Khata)</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black leading-tight truncate">
                {staff.fullName}
              </h2>
              <div className="flex items-center gap-2.5 text-[11px] font-semibold text-sky-100 mt-0.5 flex-wrap">
                {staff.phone && (
                  <a href={`tel:${staff.phone}`} className="inline-flex items-center gap-1 hover:underline">
                    <Phone className="h-3 w-3" />
                    {staff.phone}
                  </a>
                )}
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {periodText}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
              aria-label="Close staff khata"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Active Rate Pills */}
          <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
            <span className="px-2 py-0.5 rounded-lg bg-white/20 text-[10px] font-black">
              Jar: {formatCurrency(staff.jarDeliveryRate)}/pc
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white/20 text-[10px] font-black">
              Petty: {formatCurrency(staff.pettyDeliveryRate)}/pc
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white/20 text-[10px] font-black">
              Refill: {formatCurrency(staff.refillingRate)}/pc
            </span>
            {staff.hasCustomRates && (
              <span className="px-2 py-0.5 rounded-lg bg-amber-300 text-slate-950 text-[10px] font-black">
                Custom Rate
              </span>
            )}
          </div>
        </div>

        {/* 2. Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {/* 4-Column Financial Summary Strip (Earned / Advance / Paid / Net Balance) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-2xl border border-sky-200 dark:border-sky-800/60 bg-white dark:bg-[#1a2335] p-2.5 text-center shadow-xs">
              <span className="text-[9px] font-black uppercase text-sky-700 dark:text-sky-300 block">
                Earned (আয়)
              </span>
              <div className="text-sm sm:text-base font-black text-sky-700 dark:text-sky-300 mt-0.5 tabular-nums truncate">
                {formatCurrency(staff.totalEarned)}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-[#1a2335] p-2.5 text-center shadow-xs">
              <span className="text-[9px] font-black uppercase text-amber-700 dark:text-amber-300 block">
                Advance (অগ্রিম)
              </span>
              <div className="text-sm sm:text-base font-black text-amber-600 dark:text-amber-400 mt-0.5 tabular-nums truncate">
                {staff.pendingAdvance > 0 ? `−${formatCurrency(staff.pendingAdvance)}` : formatCurrency(0)}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-white dark:bg-[#1a2335] p-2.5 text-center shadow-xs">
              <span className="text-[9px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                Paid (জমা)
              </span>
              <div className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums truncate">
                {formatCurrency(staff.alreadyPaid)}
              </div>
            </div>

            <div
              className={`rounded-2xl border p-2.5 text-center shadow-xs ${
                isNegativeBal
                  ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-700"
                  : staff.balanceToPay > 0
                  ? "border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-700/60"
                  : "border-emerald-200 bg-white dark:bg-[#1a2335] dark:border-emerald-800/60"
              }`}
            >
              <span
                className={`text-[9px] font-black uppercase block ${
                  isNegativeBal
                    ? "text-amber-800 dark:text-amber-300"
                    : staff.balanceToPay > 0
                    ? "text-rose-700 dark:text-rose-300"
                    : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {isNegativeBal ? "Adv. Due (−)" : "Net Pay (বাকি)"}
              </span>
              <div
                className={`text-sm sm:text-base font-black mt-0.5 tabular-nums truncate ${
                  isNegativeBal
                    ? "text-amber-700 dark:text-amber-300"
                    : staff.balanceToPay > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {isNegativeBal
                  ? `−${formatCurrency(Math.abs(staff.balanceToPay))}`
                  : formatCurrency(staff.balanceToPay)}
              </div>
            </div>
          </div>

          {/* Calculation Breakdown Summary Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a2335] p-3 shadow-xs space-y-2">
            <div className="text-[11px] font-black text-slate-700 dark:text-slate-200 uppercase tracking-wide">
              How Pay Is Calculated (হিসাবের বিবরণ)
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between rounded-xl bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/50 px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-sky-900 dark:text-sky-200">
                  <Truck className="h-3.5 w-3.5 text-sky-600" />
                  Jar Delivery ({staff.jarDeliveryCount} × {formatCurrency(staff.jarDeliveryRate)})
                </span>
                <span className="font-black text-sky-700 dark:text-sky-300 tabular-nums">
                  +{formatCurrency(staff.jarDeliveryEarned)}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                  <Package className="h-3.5 w-3.5 text-amber-600" />
                  Petty Delivery ({staff.pettyDeliveryCount} × {formatCurrency(staff.pettyDeliveryRate)})
                </span>
                <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums">
                  +{formatCurrency(staff.pettyDeliveryEarned)}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50 px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
                  <Droplets className="h-3.5 w-3.5 text-emerald-600" />
                  Refilling ({staff.refillingCount} × {formatCurrency(staff.refillingRate)})
                </span>
                <span className="font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                  +{formatCurrency(staff.refillingEarned)}
                </span>
              </div>

              {staff.pendingAdvance > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 px-2.5 py-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
                    <Banknote className="h-3.5 w-3.5 text-rose-600" />
                    Less: Open Advance (অগ্রিম কাটা)
                  </span>
                  <span className="font-black text-rose-600 dark:text-rose-400 tabular-nums">
                    −{formatCurrency(staff.pendingAdvance)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 3 Pill Tabs: All Ledger | Payment Ledger | Work Days */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
            {[
              { id: "LEDGER" as const, label: "All Ledger", count: timeline.length },
              { id: "PAYMENTS" as const, label: "Payment Ledger", count: paymentAndAdvanceEntries.length },
              { id: "WORK" as const, label: "Work Days", count: workEntries.length },
            ].map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    active
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60"
                  }`}
                >
                  <span className="truncate">{t.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[9px] font-black leading-none shrink-0 ${
                      active
                        ? "bg-white/25 text-white"
                        : "bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Ledger Timeline */}
          {visibleEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1a2335] p-8 text-center">
              <Receipt className="h-8 w-8 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                No entries recorded in this view.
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
                            Work Earned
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
                        <div className="rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-100 dark:border-sky-900/50 p-1.5 text-center">
                          <div className="text-sky-700 dark:text-sky-300">Jar: {entry.jarCount}</div>
                          <div className="text-slate-500 dark:text-slate-400 text-[9px] tabular-nums">
                            {formatCurrency(entry.jarEarned)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/50 p-1.5 text-center">
                          <div className="text-amber-700 dark:text-amber-300">Petty: {entry.pettyCount}</div>
                          <div className="text-slate-500 dark:text-slate-400 text-[9px] tabular-nums">
                            {formatCurrency(entry.pettyEarned)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 p-1.5 text-center">
                          <div className="text-emerald-700 dark:text-emerald-300">Refill: {entry.refillCount}</div>
                          <div className="text-slate-500 dark:text-slate-400 text-[9px] tabular-nums">
                            {formatCurrency(entry.refillEarned)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic truncate">
                          {entry.notes ? `"${entry.notes}"` : "No remarks"}
                        </p>
                        <button
                          type="button"
                          onClick={() => onLogWork(staff, entry.date)}
                          className="text-[10px] font-black text-sky-600 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                        >
                          Edit Day
                        </button>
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
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 text-[10px] font-black">
                            <Banknote className="h-3 w-3" />
                            Advance Taken
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                              entry.isSettled
                                ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                                : "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                            }`}
                          >
                            {entry.isSettled ? "Deducted" : "Open / Pending"}
                          </span>
                        </div>
                        <div className="text-xs font-black text-slate-900 dark:text-white">
                          {formatPrettyDate(entry.date)} • <span className="text-slate-500 dark:text-slate-400 font-bold">{entry.method}</span>
                        </div>
                        {entry.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 italic truncate">
                            &ldquo;{entry.notes}&rdquo;
                          </p>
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

                const isAdvanceReturn =
                  entry.period === "ADVANCE_RETURN" ||
                  entry.voucher?.startsWith("ADV-RET-");

                if (isAdvanceReturn) {
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl border border-teal-300 dark:border-teal-700/60 border-l-4 border-l-teal-500 bg-teal-50/50 dark:bg-teal-950/20 p-3 shadow-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-teal-100 text-teal-800 dark:bg-teal-900/50 dark:text-teal-300 text-[10px] font-black">
                            <ArrowDownLeft className="h-3 w-3" />
                            Advance Returned (অগ্রিম ফেরত)
                          </span>
                          <span className="text-xs font-black text-slate-900 dark:text-white">
                            {formatPrettyDate(entry.date)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500 dark:text-slate-400 flex-wrap">
                          <span className="font-mono bg-white dark:bg-slate-800 px-1.5 py-0.5 rounded">
                            {entry.voucher}
                          </span>
                          <span>{entry.method}</span>
                        </div>
                        {entry.notes && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 italic truncate">
                            &ldquo;{entry.notes}&rdquo;
                          </p>
                        )}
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
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-black">
                          <ArrowDownLeft className="h-3 w-3" />
                          Salary Paid
                        </span>
                        <span className="text-xs font-black text-slate-900 dark:text-white">
                          {formatPrettyDate(entry.date)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500 dark:text-slate-400 flex-wrap">
                        <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                          {entry.voucher}
                        </span>
                        <span>{entry.method}</span>
                        {entry.advanceDeducted > 0 && (
                          <span className="text-amber-700 dark:text-amber-300">
                            (Adv −{formatCurrency(entry.advanceDeducted)})
                          </span>
                        )}
                      </div>
                      {entry.notes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 italic truncate">
                          &ldquo;{entry.notes}&rdquo;
                        </p>
                      )}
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
        </div>

        {/* 3. Sticky Quick Action Footer */}
        <div className="p-3 bg-white dark:bg-[#1a2335] border-t border-slate-200 dark:border-slate-700 grid grid-cols-4 gap-1.5 shrink-0">
          <Button
            size="sm"
            onClick={() => onLogWork(staff)}
            className="h-10 px-2 text-xs font-black rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white gap-1 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Work</span>
          </Button>
          <Button
            size="sm"
            onClick={() => onGiveAdvance(staff)}
            className="h-10 px-2 text-xs font-black rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white gap-1 cursor-pointer"
          >
            <Banknote className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Adv</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onEditRates(staff)}
            className="h-10 px-2 text-xs font-bold rounded-xl gap-1 cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Rates</span>
          </Button>
          <Button
            size="sm"
            onClick={() => onPay(staff)}
            className="h-10 px-2 text-xs font-black rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white gap-1 cursor-pointer"
          >
            <Wallet className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Pay</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
