"use client";

import * as React from "react";
import {
  Truck,
  Package,
  Droplets,
  RefreshCw,
  Settings2,
  Wallet,
  Calendar,
  Pencil,
  Plus,
  Minus,
  Save,
  BookOpen,
  Banknote,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { StaffKhataModal } from "@/components/payroll/StaffKhataModal";
import {
  getPayrollOverview,
  PayrollOverviewData,
  StaffPayrollRow,
  updateDefaultWorkRates,
  updateStaffWorkRates,
  upsertStaffWorkLog,
  giveStaffAdvance,
  returnStaffAdvance,
  payPieceRateSalary,
} from "@/modules/worklogs/worklog.service";
import { getRefillVendors } from "@/modules/jars/jar.service";
import { formatCurrency } from "@/lib/utils";
import { getISTDateString } from "@/lib/ist";

type DatePreset = "TODAY" | "YESTERDAY" | "7D" | "MONTH" | "CUSTOM";

function toIso(d: Date): string {
  return getISTDateString(d);
}

function getRange(preset: DatePreset) {
  const today = new Date();
  const todayStr = toIso(today);
  if (preset === "TODAY") return { startDate: todayStr, endDate: todayStr };
  if (preset === "YESTERDAY") {
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    return { startDate: toIso(y), endDate: toIso(y) };
  }
  if (preset === "7D") {
    const d = new Date(today);
    d.setDate(today.getDate() - 6);
    return { startDate: toIso(d), endDate: todayStr };
  }
  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  return { startDate: toIso(first), endDate: todayStr };
}

export default function PieceRatePayrollPage() {
  const { addToast } = useToast();
  const todayStr = React.useMemo(() => toIso(new Date()), []);
  const [preset, setPreset] = React.useState<DatePreset>("TODAY");
  const [startDate, setStartDate] = React.useState(todayStr);
  const [endDate, setEndDate] = React.useState(todayStr);

  const [data, setData] = React.useState<PayrollOverviewData | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Default rates modal
  const [showDefaultRates, setShowDefaultRates] = React.useState(false);
  const [defJar, setDefJar] = React.useState("0");
  const [defPetty, setDefPetty] = React.useState("0");
  const [defRef, setDefRef] = React.useState("0");

  // Per-staff rates modal
  const [rateStaff, setRateStaff] = React.useState<StaffPayrollRow | null>(null);
  const [customJar, setCustomJar] = React.useState("");
  const [customPetty, setCustomPetty] = React.useState("");
  const [customRef, setCustomRef] = React.useState("");

  // Log work modal (owner logging on behalf of staff)
  const [logStaff, setLogStaff] = React.useState<StaffPayrollRow | null>(null);
  const [logDate, setLogDate] = React.useState(todayStr);
  const [logJar, setLogJar] = React.useState(0);
  const [logPetty, setLogPetty] = React.useState(0);
  const [logRef, setLogRef] = React.useState(0);
  const [logInitialRef, setLogInitialRef] = React.useState(0);
  const [logSupplierId, setLogSupplierId] = React.useState("");
  const [logNotes, setLogNotes] = React.useState("");
  const [vendors, setVendors] = React.useState<Array<{ id: string; name: string }>>([]);

  React.useEffect(() => {
    let active = true;
    getRefillVendors()
      .then((res) => {
        if (active && res.success && res.data) setVendors(res.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Give / Return advance modal
  const [advStaff, setAdvStaff] = React.useState<StaffPayrollRow | null>(null);
  const [advMode, setAdvMode] = React.useState<"GIVE" | "RETURN">("GIVE");
  const [advAmount, setAdvAmount] = React.useState("");
  const [advMethod, setAdvMethod] = React.useState<"CASH" | "UPI" | "BANK_TRANSFER">("CASH");
  const [advDate, setAdvDate] = React.useState(todayStr);
  const [advNotes, setAdvNotes] = React.useState("");

  // Pay salary modal
  const [payStaff, setPayStaff] = React.useState<StaffPayrollRow | null>(null);
  const [payAmount, setPayAmount] = React.useState("");
  const [payDeductAdv, setPayDeductAdv] = React.useState("");
  const [payMethod, setPayMethod] = React.useState<"CASH" | "UPI" | "BANK_TRANSFER">("CASH");
  const [payNotes, setPayNotes] = React.useState("");

  // Staff Khata / Ledger modal (stores staffId so it stays live after refresh)
  const [khataStaffId, setKhataStaffId] = React.useState<string | null>(null);
  const khataStaff = React.useMemo(
    () => (khataStaffId ? data?.staffRows.find((r) => r.staffId === khataStaffId) ?? null : null),
    [khataStaffId, data?.staffRows]
  );

  const [isSaving, setIsSaving] = React.useState(false);
  useSubmitLoadingSync(isSaving, "Saving Payroll Data...", "বেতন ও কাজের হিসাব সংরক্ষণ হচ্ছে...");

  const loadData = React.useCallback(async (sDate: string, eDate: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getPayrollOverview({ startDate: sDate, endDate: eDate });
      if (!res.success || !res.data) {
        setError(res.error || "Failed to load payroll data.");
        return;
      }
      setData(res.data);
      setDefJar(String(res.data.defaultRates.jarDeliveryRate));
      setDefPetty(String(res.data.defaultRates.pettyDeliveryRate));
      setDefRef(String(res.data.defaultRates.refillingRate));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load payroll data.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData(startDate, endDate);
  }, [startDate, endDate, loadData]);

  const applyPreset = (p: DatePreset) => {
    setPreset(p);
    if (p === "CUSTOM") return;
    const r = getRange(p);
    setStartDate(r.startDate);
    setEndDate(r.endDate);
  };

  const handleSaveDefaultRates = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await updateDefaultWorkRates({
        jarDeliveryRate: Number(defJar) || 0,
        pettyDeliveryRate: Number(defPetty) || 0,
        refillingRate: Number(defRef) || 0,
      });
      if (!res.success) {
        addToast({ type: "error", title: "Save Failed", message: res.error || "Could not update rates." });
        return;
      }
      addToast({ type: "success", title: "Default Rates Updated", message: "Global Jar Delivery, Petty Delivery & Refilling rates saved." });
      setShowDefaultRates(false);
      await loadData(startDate, endDate);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveStaffRates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rateStaff) return;
    setIsSaving(true);
    try {
      const res = await updateStaffWorkRates({
        staffId: rateStaff.staffId,
        jarDeliveryRate: customJar.trim() === "" ? null : Number(customJar),
        pettyDeliveryRate: customPetty.trim() === "" ? null : Number(customPetty),
        refillingRate: customRef.trim() === "" ? null : Number(customRef),
      });
      if (!res.success) {
        addToast({ type: "error", title: "Save Failed", message: res.error || "Could not update staff rates." });
        return;
      }
      addToast({ type: "success", title: "Staff Rates Saved", message: `Updated rates for ${rateStaff.fullName}.` });
      setRateStaff(null);
      await loadData(startDate, endDate);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveWorkLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!logStaff) return;
    setIsSaving(true);
    try {
      const res = await upsertStaffWorkLog({
        staffId: logStaff.staffId,
        workDate: logDate,
        jarDeliveryCount: logJar,
        pettyDeliveryCount: logPetty,
        refillingCount: logRef,
        supplierId: logSupplierId || undefined,
        notes: logNotes,
      });
      if (!res.success) {
        addToast({ type: "error", title: "Save Failed", message: res.error || "Could not save work log." });
        return;
      }
      const refillDelta = Math.max(0, logRef - logInitialRef);
      const vendorName = vendors.find((v) => v.id === logSupplierId)?.name;
      const vendorMsg =
        logSupplierId && refillDelta > 0 && vendorName
          ? ` +${refillDelta} added to ${vendorName} khata.`
          : "";
      addToast({ type: "success", title: "Work Log Saved", message: `Updated ${logStaff.fullName}'s work for ${logDate}.${vendorMsg}` });
      setLogStaff(null);
      setLogSupplierId("");
      await loadData(startDate, endDate);
    } finally {
      setIsSaving(false);
    }
  };

  const handleGiveAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advStaff) return;
    const amt = Number(advAmount) || 0;
    if (amt <= 0) {
      addToast({ type: "error", title: "Invalid Amount", message: "Please enter a valid amount." });
      return;
    }

    if (advMode === "RETURN") {
      if (advStaff.pendingAdvance <= 0) {
        addToast({
          type: "error",
          title: "No Open Advance",
          message: `${advStaff.fullName} has no pending advance to return.`,
        });
        return;
      }
      if (amt > advStaff.pendingAdvance) {
        addToast({
          type: "error",
          title: "Amount Too High",
          message: `Cannot return more than open advance (${formatCurrency(advStaff.pendingAdvance)}).`,
        });
        return;
      }
      setIsSaving(true);
      try {
        const res = await returnStaffAdvance({
          staffId: advStaff.staffId,
          amount: amt,
          paymentMethod: advMethod,
          returnDate: advDate,
          notes: advNotes.trim() || `Advance returned by ${advStaff.fullName}`,
        });
        if (!res.success || !res.data) {
          addToast({
            type: "error",
            title: "Advance Return Failed",
            message: res.error || "Could not record advance return.",
          });
          return;
        }
        addToast({
          type: "success",
          title: "Advance Returned! (অগ্রিম ফেরত)",
          message: `${formatCurrency(res.data.returnedAmount)} returned by ${advStaff.fullName}. Remaining advance: ${formatCurrency(res.data.remainingAdvance)}.`,
        });
        setAdvStaff(null);
        await loadData(startDate, endDate);
      } finally {
        setIsSaving(false);
      }
      return;
    }

    setIsSaving(true);
    try {
      const res = await giveStaffAdvance({
        staffId: advStaff.staffId,
        amount: amt,
        paymentMethod: advMethod,
        advanceDate: advDate,
        notes: advNotes.trim() || `Advance given to ${advStaff.fullName}`,
      });
      if (!res.success) {
        addToast({ type: "error", title: "Advance Failed", message: res.error || "Could not record advance." });
        return;
      }
      addToast({
        type: "success",
        title: "Advance Recorded",
        message: `${formatCurrency(amt)} advance given to ${advStaff.fullName}. It will be auto-deducted on payout.`,
      });
      setAdvStaff(null);
      await loadData(startDate, endDate);
    } finally {
      setIsSaving(false);
    }
  };

  const handlePaySalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payStaff) return;
    const amt = Number(payAmount) || 0;
    const deductAdv = Math.max(0, Number(payDeductAdv) || 0);
    if (amt <= 0) {
      addToast({ type: "error", title: "Invalid Amount", message: "Please enter a valid payment amount." });
      return;
    }
    setIsSaving(true);
    try {
      const periodLabel = startDate === endDate ? startDate : `${startDate} to ${endDate}`;
      const res = await payPieceRateSalary({
        staffId: payStaff.staffId,
        amount: amt,
        deductAdvanceAmount: deductAdv,
        periodLabel,
        paymentMethod: payMethod,
        paymentDate: todayStr,
        notes: payNotes.trim() || `Piece-rate payout for ${periodLabel}`,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Payment Failed", message: res.error || "Could not record payout." });
        return;
      }
      addToast({
        type: "success",
        title: "Salary Paid",
        message:
          res.data.advanceDeducted > 0
            ? `Paid ${formatCurrency(amt)} to ${payStaff.fullName} (Advance ${formatCurrency(res.data.advanceDeducted)} deducted • #${res.data.voucherNumber}).`
            : `Paid ${formatCurrency(amt)} to ${payStaff.fullName} (Voucher #${res.data.voucherNumber}).`,
      });
      setPayStaff(null);
      await loadData(startDate, endDate);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading && !data) {
    return <LoadingState fullPage message="Loading Staff Work & Payroll..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4 max-w-7xl mx-auto pb-16">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black mb-1">
            <Wallet className="h-3.5 w-3.5" />
            <span>কাজ অনুযায়ী বেতন হিসাব (Piece-Rate Payroll)</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white">
            Staff Work & Payroll
          </h1>
          <p className="text-[11px] sm:text-xs text-sky-100 mt-0.5 font-medium">
            Track daily Jar Delivery, Petty Delivery &amp; Refilling and decide each person&apos;s payout.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadData(startDate, endDate)}
            disabled={isLoading}
            className="h-9 bg-white/15 hover:bg-white/25 text-white border-white/30 hover:text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setShowDefaultRates(true)}
            className="h-9 bg-white text-blue-700 hover:bg-sky-50 text-xs font-black shadow-sm cursor-pointer gap-1"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Set Rates
          </Button>
        </div>
      </div>

      {/* Date Filter Bar */}
      <div className="rounded-2xl border border-sky-200/90 dark:border-slate-700 bg-white dark:bg-card p-2.5 sm:p-3 shadow-xs space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {(
            [
              { id: "TODAY", label: "Today" },
              { id: "YESTERDAY", label: "Yesterday" },
              { id: "7D", label: "7 Days" },
              { id: "MONTH", label: "This Month" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => applyPreset(item.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
                preset === item.id
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-sky-50 text-sky-800 border border-sky-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-sky-600 shrink-0" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset("CUSTOM");
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="w-full h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-slate-900 px-2 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-black text-slate-500 shrink-0">TO</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset("CUSTOM");
                setEndDate(e.target.value);
              }}
              className="w-full h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-slate-900 px-2 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* 4-Column Compact Mini-KPI Strip */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 block">
            Jar Del.
          </span>
          <div className="text-base sm:text-xl font-black text-sky-600 dark:text-sky-400 mt-0.5">
            {data?.totalJarDeliveries || 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 block">
            Petty Del.
          </span>
          <div className="text-base sm:text-xl font-black text-amber-500 mt-0.5">
            {data?.totalPettyDeliveries || 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 block">
            Refilling
          </span>
          <div className="text-base sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
            {data?.totalRefillings || 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase text-slate-500 dark:text-slate-400 block">
            To Pay
          </span>
          <div className="text-xs sm:text-xl font-black text-rose-600 dark:text-rose-400 mt-0.5 truncate">
            {formatCurrency(data?.totalBalanceToPay || 0)}
          </div>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => void loadData(startDate, endDate)} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {(data?.staffRows || []).map((row) => (
            <div
              key={row.staffId}
              className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card p-3.5 shadow-xs space-y-3"
            >
              {/* Staff Header */}
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setKhataStaffId(row.staffId)}
                  className="min-w-0 text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 truncate transition-colors">
                      {row.fullName}
                    </h3>
                    {row.hasCustomRates && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                        Custom Rate
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {row.phone} • Tap for Khata
                  </p>
                </button>

                {(row.totalEarned > 0 || row.pendingAdvance > 0 || row.alreadyPaid > 0) && (
                  <div className="text-right shrink-0">
                    <div
                      className={`text-lg font-black leading-none tabular-nums ${
                        row.balanceToPay < 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-slate-900 dark:text-white"
                      }`}
                    >
                      {row.balanceToPay < 0
                        ? `−${formatCurrency(Math.abs(row.balanceToPay))}`
                        : formatCurrency(row.balanceToPay)}
                    </div>
                    <span
                      className={`text-[10px] font-black block mt-0.5 ${
                        row.balanceToPay < 0
                          ? "text-amber-600 dark:text-amber-400"
                          : row.balanceToPay > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {row.balanceToPay < 0
                        ? "Advance Taken"
                        : row.balanceToPay > 0
                        ? `Earned ${formatCurrency(row.totalEarned)}`
                        : "Paid"}
                    </span>
                    {row.pendingAdvance > 0 && row.balanceToPay >= 0 && (
                      <span className="text-[9px] font-bold text-amber-600 dark:text-amber-400 block">
                        Adv −{formatCurrency(row.pendingAdvance)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* 3 Clearly Labeled Work Breakdown Boxes */}
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-2 space-y-0.5">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-black text-sky-800 dark:text-sky-200">
                    <Truck className="h-3 w-3 shrink-0" />
                    <span>Jar Del.</span>
                  </div>
                  <div className="text-[9px] font-bold text-sky-700/80 dark:text-sky-300/80 leading-none">
                    জার ডেলিভারি
                  </div>
                  <div className="text-base font-black text-sky-700 dark:text-sky-300 leading-tight pt-0.5">
                    {row.jarDeliveryCount}
                  </div>
                  {row.jarDeliveryRate > 0 && (
                    <div className="text-[9px] font-bold text-slate-600 dark:text-slate-400">
                      ×{formatCurrency(row.jarDeliveryRate)} = {formatCurrency(row.jarDeliveryEarned)}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-2 space-y-0.5">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-black text-amber-800 dark:text-amber-200">
                    <Package className="h-3 w-3 shrink-0" />
                    <span>Petty Del.</span>
                  </div>
                  <div className="text-[9px] font-bold text-amber-700/80 dark:text-amber-300/80 leading-none">
                    পেটি ডেলিভারি
                  </div>
                  <div className="text-base font-black text-amber-700 dark:text-amber-300 leading-tight pt-0.5">
                    {row.pettyDeliveryCount}
                  </div>
                  {row.pettyDeliveryRate > 0 && (
                    <div className="text-[9px] font-bold text-slate-600 dark:text-slate-400">
                      ×{formatCurrency(row.pettyDeliveryRate)} = {formatCurrency(row.pettyDeliveryEarned)}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2 space-y-0.5">
                  <div className="flex items-center justify-center gap-1 text-[10px] font-black text-emerald-800 dark:text-emerald-200">
                    <Droplets className="h-3 w-3 shrink-0" />
                    <span>Refilling</span>
                  </div>
                  <div className="text-[9px] font-bold text-emerald-700/80 dark:text-emerald-300/80 leading-none">
                    রিফিলিং
                  </div>
                  <div className="text-base font-black text-emerald-700 dark:text-emerald-300 leading-tight pt-0.5">
                    {row.refillingCount}
                  </div>
                  {row.refillingRate > 0 && (
                    <div className="text-[9px] font-bold text-slate-600 dark:text-slate-400">
                      ×{formatCurrency(row.refillingRate)} = {formatCurrency(row.refillingEarned)}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 sm:flex items-center gap-1.5 pt-1">
                <Button
                  size="sm"
                  onClick={() => setKhataStaffId(row.staffId)}
                  className="h-9 px-2.5 text-xs font-black rounded-xl bg-gradient-to-r from-indigo-500 to-blue-600 text-white gap-1 cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Khata
                </Button>

                <Button
                  size="sm"
                  onClick={() => {
                    setAdvStaff(row);
                    setAdvMode("GIVE");
                    setAdvAmount("");
                    setAdvDate(todayStr);
                    setAdvNotes("");
                  }}
                  className="h-9 px-2.5 text-xs font-black rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white gap-1 cursor-pointer"
                >
                  <Banknote className="h-3.5 w-3.5" />
                  Advance
                </Button>

                <Button
                  size="sm"
                  onClick={() => {
                    const existingToday = row.logs.find((l) => l.work_date === endDate);
                    setLogStaff(row);
                    setLogDate(endDate);
                    setLogJar(existingToday?.delivery_count ?? 0);
                    setLogPetty(existingToday?.petty_delivery_count ?? 0);
                    setLogRef(existingToday?.refilling_count ?? 0);
                    setLogInitialRef(existingToday?.refilling_count ?? 0);
                    setLogSupplierId("");
                    setLogNotes(existingToday?.notes ?? "");
                  }}
                  className="h-9 px-2.5 text-xs font-black rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Log Work
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRateStaff(row);
                    setCustomJar(row.rawJarDeliveryRate !== null ? String(row.rawJarDeliveryRate) : "");
                    setCustomPetty(row.rawPettyDeliveryRate !== null ? String(row.rawPettyDeliveryRate) : "");
                    setCustomRef(row.rawRefillingRate !== null ? String(row.rawRefillingRate) : "");
                  }}
                  className="h-9 px-2.5 text-xs font-bold rounded-xl gap-1 cursor-pointer"
                >
                  <Pencil className="h-3 w-3" />
                  Rates
                </Button>

                <Button
                  size="sm"
                  onClick={() => {
                    setPayStaff(row);
                    setPayAmount(row.balanceToPay > 0 ? String(row.balanceToPay) : "");
                    setPayDeductAdv(row.pendingAdvance > 0 ? String(Math.min(row.pendingAdvance, Math.max(0, row.totalEarned - row.alreadyPaid))) : "0");
                    setPayNotes("");
                  }}
                  className="col-span-2 sm:flex-1 h-9 text-xs font-black rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white gap-1 cursor-pointer"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  {row.balanceToPay > 0 ? `Pay ${formatCurrency(row.balanceToPay)}` : "Pay Staff"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal 1: Global Default Rates */}
      <Dialog
        isOpen={showDefaultRates}
        onClose={() => !isSaving && setShowDefaultRates(false)}
        title="Default Piece Rates"
        description="Optional ₹ paid per unit for all staff (unless overridden)"
      >
        <form onSubmit={handleSaveDefaultRates} className="space-y-3">
          <Input label="Jar Delivery Rate (₹ per jar delivery)" type="number" step="0.5" min="0" value={defJar} onChange={(e) => setDefJar(e.target.value)} required />
          <Input label="Petty Delivery Rate (₹ per petty delivery)" type="number" step="0.5" min="0" value={defPetty} onChange={(e) => setDefPetty(e.target.value)} required />
          <Input label="Refilling Rate (₹ per refill)" type="number" step="0.5" min="0" value={defRef} onChange={(e) => setDefRef(e.target.value)} required />
          <Button type="submit" disabled={isSaving} className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black gap-1.5 cursor-pointer">
            <Save className="h-4 w-4" /> Save Default Rates
          </Button>
        </form>
      </Dialog>

      {/* Modal 2: Per-Staff Custom Rates */}
      <Dialog
        isOpen={Boolean(rateStaff)}
        onClose={() => !isSaving && setRateStaff(null)}
        title={rateStaff ? `Custom Rates — ${rateStaff.fullName}` : "Custom Rates"}
        description="Leave blank to use the global default rate"
      >
        <form onSubmit={handleSaveStaffRates} className="space-y-3">
          <Input label="Jar Delivery Rate (₹)" type="number" step="0.5" min="0" placeholder="Enter rate" value={customJar} onChange={(e) => setCustomJar(e.target.value)} />
          <Input label="Petty Delivery Rate (₹)" type="number" step="0.5" min="0" placeholder="Enter rate" value={customPetty} onChange={(e) => setCustomPetty(e.target.value)} />
          <Input label="Refilling Rate (₹)" type="number" step="0.5" min="0" placeholder="Enter rate" value={customRef} onChange={(e) => setCustomRef(e.target.value)} />
          <Button type="submit" disabled={isSaving} className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black gap-1.5 cursor-pointer">
            <Save className="h-4 w-4" /> Save Staff Rates
          </Button>
        </form>
      </Dialog>

      {/* Modal 3: Log / Edit Work Count */}
      <Dialog
        isOpen={Boolean(logStaff)}
        onClose={() => !isSaving && setLogStaff(null)}
        title={logStaff ? `Log Work — ${logStaff.fullName}` : "Log Work"}
        description="Enter daily counts for Jar Delivery, Petty Delivery & Refilling"
      >
        <form onSubmit={handleSaveWorkLog} className="space-y-3">
          <Input label="Work Date" type="date" value={logDate} onChange={(e) => setLogDate(e.target.value)} required />
          {(
            [
              { label: "Jar Delivery (জার ডেলিভারি)", val: logJar, set: setLogJar },
              { label: "Petty Delivery (পেটি ডেলিভারি)", val: logPetty, set: setLogPetty },
              { label: "Refilling (রিফিলিং)", val: logRef, set: setLogRef },
            ] as const
          ).map((f) => (
            <div key={f.label} className="flex items-center justify-between bg-white dark:bg-slate-900 border-2 border-sky-200 dark:border-slate-700 rounded-xl p-2.5">
              <span className="text-xs font-black text-slate-900 dark:text-white">{f.label}</span>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => f.set(Math.max(0, f.val - 1))} className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center cursor-pointer">
                  <Minus className="h-4 w-4" />
                </button>
                <input type="number" min={0} value={f.val} onChange={(e) => f.set(Math.max(0, parseInt(e.target.value, 10) || 0))} className="w-14 h-9 text-center rounded-xl border-2 border-sky-300 dark:border-slate-700 font-black text-sm" />
                <button type="button" onClick={() => f.set(f.val + 1)} className="h-9 w-9 rounded-xl bg-sky-500 text-white flex items-center justify-center cursor-pointer">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {/* Vendor selection for refilling */}
          <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 space-y-1">
            <label className="block text-[10px] font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
              Refill Vendor / Plant (ভেন্ডর বেছে নিন)
            </label>
            <select
              value={logSupplierId}
              onChange={(e) => setLogSupplierId(e.target.value)}
              className="w-full h-10 px-2.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">— Select Vendor (Optional) —</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            {logSupplierId && logRef > logInitialRef && (
              <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                +{logRef - logInitialRef} jar fill-up will be added to{" "}
                {vendors.find((v) => v.id === logSupplierId)?.name || "vendor"}&apos;s khata.
              </p>
            )}
          </div>
          <Input label="Notes (Optional)" value={logNotes} onChange={(e) => setLogNotes(e.target.value)} placeholder="Any remarks" />
          <Button type="submit" disabled={isSaving} className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black gap-1.5 cursor-pointer">
            <Save className="h-4 w-4" /> Save Work Log
          </Button>
        </form>
      </Dialog>

      {/* Modal 4: Pay Salary (Auto-Deducts Open Advance) */}
      <Dialog
        isOpen={Boolean(payStaff)}
        onClose={() => !isSaving && setPayStaff(null)}
        title={payStaff ? `Pay ${payStaff.fullName}` : "Pay Salary"}
        description="Deducts any open advance automatically & records into Payment Ledger"
      >
        <form onSubmit={handlePaySalary} className="space-y-3">
          {payStaff && payStaff.pendingAdvance > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs space-y-1">
              <div className="flex justify-between font-bold text-amber-900 dark:text-amber-200">
                <span>Earned (before advance):</span>
                <span>{formatCurrency(Math.max(0, payStaff.totalEarned - payStaff.alreadyPaid))}</span>
              </div>
              <div className="flex justify-between font-bold text-rose-700 dark:text-rose-300">
                <span>Open Advance Taken:</span>
                <span>−{formatCurrency(payStaff.pendingAdvance)}</span>
              </div>
              <div className="flex justify-between font-black text-slate-900 dark:text-white pt-1 border-t border-amber-200 dark:border-amber-800">
                <span>Net Balance:</span>
                <span>
                  {payStaff.balanceToPay < 0
                    ? `−${formatCurrency(Math.abs(payStaff.balanceToPay))}`
                    : formatCurrency(payStaff.balanceToPay)}
                </span>
              </div>
            </div>
          )}

          <Input label="Net Cash/UPI to Pay Now (₹)" type="number" step="0.01" min="1" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required />

          {payStaff && payStaff.pendingAdvance > 0 && (
            <Input
              label={`Advance to Deduct Now (Max ${formatCurrency(payStaff.pendingAdvance)})`}
              type="number"
              step="0.01"
              min="0"
              max={payStaff.pendingAdvance}
              value={payDeductAdv}
              onChange={(e) => {
                const v = Math.min(payStaff.pendingAdvance, Math.max(0, Number(e.target.value) || 0));
                setPayDeductAdv(String(v));
                const gross = Math.max(0, payStaff.totalEarned - payStaff.alreadyPaid);
                if (gross > 0) {
                  setPayAmount(String(Math.max(0, Math.round((gross - v) * 100) / 100)));
                }
              }}
            />
          )}

          <div className="space-y-1">
            <label className="block text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200">
              Payment Method
            </label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as "CASH" | "UPI" | "BANK_TRANSFER")}
              className="w-full h-11 rounded-xl border-2 border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-bold"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>
          <Input label="Notes (Optional)" value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="e.g. Monthly payout" />
          <Button type="submit" disabled={isSaving} className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-black gap-1.5 cursor-pointer">
            <Wallet className="h-4 w-4" /> Confirm Payout
          </Button>
        </form>
      </Dialog>

      {/* Modal 5: Give / Return Staff Advance */}
      <Dialog
        isOpen={Boolean(advStaff)}
        onClose={() => !isSaving && setAdvStaff(null)}
        title={
          advStaff
            ? advMode === "RETURN"
              ? `Return Advance — ${advStaff.fullName}`
              : `Give Advance — ${advStaff.fullName}`
            : "Staff Advance"
        }
        description={
          advMode === "RETURN"
            ? "Record advance money returned by staff and update their ledger"
            : "Shows as negative balance (−₹) and auto-deducts from future salary"
        }
      >
        <form onSubmit={handleGiveAdvance} className="space-y-3">
          {/* Mode Toggle: Give vs Return */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted">
            <button
              type="button"
              onClick={() => {
                setAdvMode("GIVE");
                setAdvAmount("");
              }}
              className={`h-9 rounded-lg text-xs font-black transition-all cursor-pointer ${
                advMode === "GIVE"
                  ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              + Give Advance
            </button>
            <button
              type="button"
              onClick={() => {
                setAdvMode("RETURN");
                setAdvAmount(
                  advStaff && advStaff.pendingAdvance > 0
                    ? String(advStaff.pendingAdvance)
                    : ""
                );
              }}
              className={`h-9 rounded-lg text-xs font-black transition-all cursor-pointer ${
                advMode === "RETURN"
                  ? "bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              ↩ Return Advance
            </button>
          </div>

          {advStaff && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-xs flex items-center justify-between font-bold text-amber-900 dark:text-amber-200">
              <span>Current Open Advance:</span>
              <div className="flex items-center gap-2">
                <span>{formatCurrency(advStaff.pendingAdvance)}</span>
                {advMode === "RETURN" && advStaff.pendingAdvance > 0 && (
                  <button
                    type="button"
                    onClick={() => setAdvAmount(String(advStaff.pendingAdvance))}
                    className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black cursor-pointer"
                  >
                    Full
                  </button>
                )}
              </div>
            </div>
          )}

          {advMode === "RETURN" && advStaff && advStaff.pendingAdvance <= 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3 text-xs font-bold text-muted-foreground text-center">
              No pending advance to return for {advStaff.fullName}.
            </div>
          )}

          <Input
            label={advMode === "RETURN" ? "Return Amount (₹)" : "Advance Amount (₹)"}
            type="number"
            step="0.01"
            min="1"
            max={advMode === "RETURN" && advStaff ? advStaff.pendingAdvance : undefined}
            placeholder={advMode === "RETURN" ? "e.g. 5000" : "e.g. 500"}
            value={advAmount}
            onChange={(e) => setAdvAmount(e.target.value)}
            required
          />
          <Input
            label={advMode === "RETURN" ? "Return Date" : "Advance Date"}
            type="date"
            value={advDate}
            onChange={(e) => setAdvDate(e.target.value)}
            required
          />
          <div className="space-y-1">
            <label className="block text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200">
              Payment Method
            </label>
            <select
              value={advMethod}
              onChange={(e) => setAdvMethod(e.target.value as "CASH" | "UPI" | "BANK_TRANSFER")}
              className="w-full h-11 rounded-xl border-2 border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-bold"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>
          <Input
            label="Reason / Notes (Optional)"
            value={advNotes}
            onChange={(e) => setAdvNotes(e.target.value)}
            placeholder={advMode === "RETURN" ? "e.g. Returned in cash" : "e.g. Personal advance"}
          />
          <Button
            type="submit"
            disabled={isSaving || (advMode === "RETURN" && Boolean(advStaff && advStaff.pendingAdvance <= 0))}
            className={`w-full h-11 rounded-xl text-white font-black gap-1.5 cursor-pointer ${
              advMode === "RETURN"
                ? "bg-gradient-to-r from-teal-500 to-emerald-600"
                : "bg-gradient-to-r from-amber-500 to-orange-500"
            }`}
          >
            <Banknote className="h-4 w-4" />
            {advMode === "RETURN" ? "Record Advance Return" : "Record Advance"}
          </Button>
        </form>
      </Dialog>

      {/* Modal 6: Staff Payroll Khata / Ledger */}
      <StaffKhataModal
        staff={khataStaff}
        startDate={startDate}
        endDate={endDate}
        onClose={() => setKhataStaffId(null)}
        onLogWork={(staffRow, date) => {
          const targetDate = date || endDate;
          const existing = staffRow.logs.find((l) => l.work_date === targetDate);
          setLogStaff(staffRow);
          setLogDate(targetDate);
          setLogJar(existing?.delivery_count ?? 0);
          setLogPetty(existing?.petty_delivery_count ?? 0);
          setLogRef(existing?.refilling_count ?? 0);
          setLogNotes(existing?.notes ?? "");
        }}
        onEditRates={(staffRow) => {
          setRateStaff(staffRow);
          setCustomJar(staffRow.rawJarDeliveryRate !== null ? String(staffRow.rawJarDeliveryRate) : "");
          setCustomPetty(staffRow.rawPettyDeliveryRate !== null ? String(staffRow.rawPettyDeliveryRate) : "");
          setCustomRef(staffRow.rawRefillingRate !== null ? String(staffRow.rawRefillingRate) : "");
        }}
        onGiveAdvance={(staffRow) => {
          setAdvStaff(staffRow);
          setAdvAmount("");
          setAdvDate(todayStr);
          setAdvNotes("");
        }}
        onPay={(staffRow) => {
          setPayStaff(staffRow);
          setPayAmount(staffRow.balanceToPay > 0 ? String(staffRow.balanceToPay) : "");
          setPayDeductAdv(
            staffRow.pendingAdvance > 0
              ? String(Math.min(staffRow.pendingAdvance, Math.max(0, staffRow.totalEarned - staffRow.alreadyPaid)))
              : "0"
          );
          setPayNotes("");
        }}
      />
    </div>
  );
}
