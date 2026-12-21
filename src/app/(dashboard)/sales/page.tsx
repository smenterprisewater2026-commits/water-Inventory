"use client";

import * as React from "react";
import {
  TrendingUp,
  TrendingDown,
  Wallet,
  ShoppingBag,
  Clock,
  RefreshCw,
  Search,
  Calendar,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  Users,
  Fuel,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import {
  getSalesReport,
  SalesReportData,
  SalesTxType,
} from "@/modules/sales/sales.service";
import { formatCurrency } from "@/lib/utils";

type DatePreset = "TODAY" | "YESTERDAY" | "7D" | "MONTH" | "ALL" | "CUSTOM";
type TypeFilter = "ALL" | "SALES" | "COLLECTED" | "PURCHASE" | "EXPENSE" | "SALARY";

const PAGE_SIZE = 15;

function toIso(d: Date): string {
  return d.toISOString().split("T")[0];
}

function getPresetRange(preset: DatePreset): { startDate: string; endDate: string } {
  const today = new Date();
  const todayStr = toIso(today);

  if (preset === "TODAY") {
    return { startDate: todayStr, endDate: todayStr };
  }
  if (preset === "YESTERDAY") {
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    const yStr = toIso(y);
    return { startDate: yStr, endDate: yStr };
  }
  if (preset === "7D") {
    const d = new Date(today);
    d.setDate(today.getDate() - 6);
    return { startDate: toIso(d), endDate: todayStr };
  }
  if (preset === "MONTH") {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    return { startDate: toIso(first), endDate: todayStr };
  }
  return { startDate: "2020-01-01", endDate: "2099-12-31" };
}

function getTxStyle(type: SalesTxType) {
  switch (type) {
    case "PAYMENT_COLLECTED":
      return {
        card: "border-emerald-300/90 dark:border-emerald-700/60 bg-gradient-to-b from-white to-emerald-50/70 dark:from-card dark:to-emerald-950/20",
        pill: "bg-gradient-to-r from-emerald-500 to-teal-500 text-white",
        label: "Collected",
        icon: ArrowDownLeft,
        amountClass: "text-emerald-600 dark:text-emerald-400",
        prefix: "+",
      };
    case "POS_SALE":
      return {
        card: "border-emerald-300/90 dark:border-emerald-700/60 bg-gradient-to-b from-white to-teal-50/70 dark:from-card dark:to-teal-950/20",
        pill: "bg-gradient-to-r from-teal-500 to-emerald-600 text-white",
        label: "POS Sale",
        icon: Receipt,
        amountClass: "text-emerald-600 dark:text-emerald-400",
        prefix: "+",
      };
    case "ORDER_SALE":
      return {
        card: "border-sky-300/90 dark:border-sky-700/60 bg-gradient-to-b from-white to-sky-50/70 dark:from-card dark:to-sky-950/20",
        pill: "bg-gradient-to-r from-sky-500 to-blue-600 text-white",
        label: "Order Sale",
        icon: TrendingUp,
        amountClass: "text-sky-600 dark:text-sky-400",
        prefix: "",
      };
    case "PURCHASE":
      return {
        card: "border-indigo-300/90 dark:border-indigo-700/60 bg-gradient-to-b from-white to-indigo-50/70 dark:from-card dark:to-indigo-950/20",
        pill: "bg-gradient-to-r from-indigo-500 to-blue-600 text-white",
        label: "Purchase",
        icon: ShoppingBag,
        amountClass: "text-indigo-600 dark:text-indigo-400",
        prefix: "",
      };
    case "SUPPLIER_PAYMENT":
      return {
        card: "border-amber-300/90 dark:border-amber-700/60 bg-gradient-to-b from-white to-amber-50/70 dark:from-card dark:to-amber-950/20",
        pill: "bg-gradient-to-r from-amber-500 to-orange-500 text-white",
        label: "Paid Supplier",
        icon: ArrowUpRight,
        amountClass: "text-rose-600 dark:text-rose-400",
        prefix: "-",
      };
    case "SALARY":
      return {
        card: "border-blue-300/90 dark:border-blue-700/60 bg-gradient-to-b from-white to-blue-50/70 dark:from-card dark:to-blue-950/20",
        pill: "bg-gradient-to-r from-blue-600 to-indigo-600 text-white",
        label: "Salary",
        icon: Users,
        amountClass: "text-rose-600 dark:text-rose-400",
        prefix: "-",
      };
    case "EXPENSE":
    default:
      return {
        card: "border-rose-300/90 dark:border-rose-700/60 bg-gradient-to-b from-white to-rose-50/70 dark:from-card dark:to-rose-950/20",
        pill: "bg-gradient-to-r from-rose-500 to-red-500 text-white",
        label: "Expense",
        icon: Fuel,
        amountClass: "text-rose-600 dark:text-rose-400",
        prefix: "-",
      };
  }
}

export default function SalesReportPage() {
  const todayStr = React.useMemo(() => toIso(new Date()), []);
  const [preset, setPreset] = React.useState<DatePreset>("TODAY");
  const [startDate, setStartDate] = React.useState(todayStr);
  const [endDate, setEndDate] = React.useState(todayStr);
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [currentPage, setCurrentPage] = React.useState(1);

  const [report, setReport] = React.useState<SalesReportData | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const loadReport = React.useCallback(async (sDate: string, eDate: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getSalesReport({ startDate: sDate, endDate: eDate });
      if (!res.success || !res.data) {
        setError(res.error || "Failed to load sales report.");
        return;
      }
      setReport(res.data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load sales report.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadReport(startDate, endDate);
  }, [startDate, endDate, loadReport]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [typeFilter, searchQuery, startDate, endDate]);

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    if (next === "CUSTOM") return;
    const range = getPresetRange(next);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const filteredTx = React.useMemo(() => {
    const list = report?.transactions || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((tx) => {
      if (typeFilter === "SALES" && tx.type !== "ORDER_SALE" && tx.type !== "POS_SALE") return false;
      if (typeFilter === "COLLECTED" && tx.type !== "PAYMENT_COLLECTED" && tx.type !== "POS_SALE") return false;
      if (typeFilter === "PURCHASE" && tx.type !== "PURCHASE" && tx.type !== "SUPPLIER_PAYMENT") return false;
      if (typeFilter === "EXPENSE" && tx.type !== "EXPENSE") return false;
      if (typeFilter === "SALARY" && tx.type !== "SALARY") return false;

      if (q) {
        const hay = `${tx.title} ${tx.partyName} ${tx.reference} ${tx.paymentMethod || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [report, typeFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTx.length / PAGE_SIZE));
  const paginatedTx = React.useMemo(
    () => filteredTx.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredTx, currentPage]
  );

  if (isLoading && !report) {
    return <LoadingState fullPage message="Loading Sales & Money Report..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4 max-w-7xl mx-auto pb-16">
      {/* Vibrant Orders-Matched Header */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black mb-1">
            <TrendingUp className="h-3.5 w-3.5" />
            <span>বিক্রি, জমা ও খরচের সম্পূর্ণ হিসাব</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white">
            Sales & Monetary Report
          </h1>
          <p className="text-[11px] sm:text-xs text-sky-100 mt-0.5 font-medium">
            Track total sold, money collected, customer dues, purchases, expenses & net earnings.
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => void loadReport(startDate, endDate)}
          disabled={isLoading}
          className="h-9 bg-white/15 hover:bg-white/25 text-white border-white/30 hover:text-white text-xs font-bold self-start sm:self-center cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Date Filter Bar (Presets + Specific Date Picker) */}
      <div className="rounded-2xl border border-sky-200/90 dark:border-slate-700 bg-white dark:bg-card p-2.5 sm:p-3 shadow-xs space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {(
            [
              { id: "TODAY", label: "Today" },
              { id: "YESTERDAY", label: "Yesterday" },
              { id: "7D", label: "7 Days" },
              { id: "MONTH", label: "This Month" },
              { id: "ALL", label: "All Time" },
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
              aria-label="From date"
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
              aria-label="To date"
              className="w-full h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-slate-900 px-2 text-xs font-bold text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={() => void loadReport(startDate, endDate)} />
      ) : (
        <>
          {/* 6 Crisp Financial KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
            {/* 1. Total Sold */}
            <div className="rounded-2xl border border-sky-200 dark:border-sky-700/60 bg-gradient-to-b from-white to-sky-50/70 dark:from-card dark:to-sky-950/20 p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  Total Sold (বিক্রি)
                </span>
                <TrendingUp className="h-4 w-4 text-sky-600" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-sky-600 dark:text-sky-400 mt-1 truncate">
                {formatCurrency(report?.totalSold || 0)}
              </div>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {report?.ordersCount || 0} orders • {report?.deliveredOrdersCount || 0} delivered
              </p>
            </div>

            {/* 2. Money Collected */}
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-700/60 bg-gradient-to-b from-white to-emerald-50/70 dark:from-card dark:to-emerald-950/20 p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Collected (জমা)
                </span>
                <Wallet className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                {formatCurrency(report?.totalCollected || 0)}
              </div>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Cash, UPI & POS received
              </p>
            </div>

            {/* 3. Pending from Customers */}
            <div className="rounded-2xl border border-rose-200 dark:border-rose-700/60 bg-gradient-to-b from-white to-rose-50/70 dark:from-card dark:to-rose-950/20 p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-300">
                  Pending Due (বাকি)
                </span>
                <Clock className="h-4 w-4 text-rose-600" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400 mt-1 truncate">
                {formatCurrency(report?.pendingFromCustomers || 0)}
              </div>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Period unpaid: {formatCurrency(report?.periodPendingTotal || 0)}
              </p>
            </div>

            {/* 4. Product Purchases (Bought) */}
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-700/60 bg-gradient-to-b from-white to-indigo-50/70 dark:from-card dark:to-indigo-950/20 p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Bought / PO (কেনা)
                </span>
                <ShoppingBag className="h-4 w-4 text-indigo-600" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1 truncate">
                {formatCurrency(report?.totalBought || 0)}
              </div>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Paid: {formatCurrency(report?.supplierPaidTotal || 0)}
              </p>
            </div>

            {/* 5. Expenses & Salaries */}
            <div className="rounded-2xl border border-amber-200 dark:border-amber-700/60 bg-gradient-to-b from-white to-amber-50/70 dark:from-card dark:to-amber-950/20 p-3 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Expenses (খরচ)
                </span>
                <TrendingDown className="h-4 w-4 text-amber-600" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 truncate">
                {formatCurrency((report?.totalExpenses || 0) + (report?.totalSalaries || 0))}
              </div>
              <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                Ops: {formatCurrency(report?.totalExpenses || 0)} • Sal: {formatCurrency(report?.totalSalaries || 0)}
              </p>
            </div>

            {/* 6. Net Cash Flow / Earnings */}
            <div
              className={`rounded-2xl border-2 p-3 shadow-xs ${
                (report?.netCashFlow || 0) >= 0
                  ? "border-emerald-400 dark:border-emerald-600 bg-gradient-to-r from-emerald-500 to-teal-500 text-white"
                  : "border-rose-400 dark:border-rose-600 bg-gradient-to-r from-rose-500 to-red-500 text-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-white/90">
                  Net Earnings (হাতে রইল)
                </span>
                <Wallet className="h-4 w-4 text-white" />
              </div>
              <div className="text-xl sm:text-2xl font-black text-white mt-1 truncate">
                {formatCurrency(report?.netCashFlow || 0)}
              </div>
              <p className="text-[10px] font-bold text-white/85 mt-0.5 truncate">
                Collected − Money Out
              </p>
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card p-2.5 sm:p-3 shadow-xs space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-600 pointer-events-none" />
              <Input
                placeholder="Search customer, supplier, order #, voucher..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-xs h-10 rounded-xl"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "SALES", label: "Sales" },
                  { id: "COLLECTED", label: "Collected" },
                  { id: "PURCHASE", label: "Purchases" },
                  { id: "EXPENSE", label: "Expenses" },
                  { id: "SALARY", label: "Salaries" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
                    typeFilter === tab.id
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                      : "bg-sky-50 text-sky-800 border border-sky-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Monetary Transaction List */}
          {filteredTx.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-card p-10 text-center space-y-1">
              <Receipt className="h-8 w-8 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No transactions for this date range
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Try choosing another date or selecting &ldquo;All Time&rdquo;.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {paginatedTx.map((tx) => {
                const st = getTxStyle(tx.type);
                const Icon = st.icon;
                return (
                  <div
                    key={tx.id}
                    className={`rounded-2xl border p-3 shadow-xs flex items-center justify-between gap-3 ${st.card}`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${st.pill}`}>
                          <Icon className="h-3 w-3" />
                          {st.label}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {tx.date}
                        </span>
                        {tx.reference && (
                          <span className="text-[10px] font-mono font-bold text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                            #{tx.reference.slice(-8)}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                        {tx.partyName}
                      </h3>
                      <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                        {tx.title}
                        {tx.paymentMethod ? ` • ${tx.paymentMethod}` : ""}
                        {tx.status ? ` • ${tx.status}` : ""}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className={`text-base font-black leading-none ${st.amountClass}`}>
                        {st.prefix}
                        {formatCurrency(tx.amount)}
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card px-2 shadow-xs">
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  totalItems={filteredTx.length}
                  pageSize={PAGE_SIZE}
                  onPageChange={(p) => {
                    setCurrentPage(p);
                    if (typeof window !== "undefined") {
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }
                  }}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
