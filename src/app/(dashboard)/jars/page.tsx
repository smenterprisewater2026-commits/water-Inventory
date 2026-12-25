"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  Droplets,
  Search,
  RefreshCw,
  Scale,
  Phone,
  Plus,
  CheckCircle2,
  Package,
  X,
  MapPin,
  BookOpen,
  Truck,
  ArrowDownLeft,
  Store,
  History,
  Clock,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scroll-lock";
import { getDirectInventoryJarSummary, adjustCustomerJars, adjustEmptyJarStock } from "@/modules/jars/jar.service";
import { RefillJarsModal } from "@/components/jars/RefillJarsModal";
import { formatISTDateTime } from "@/lib/ist";
import { adjustStock } from "@/modules/inventory/inventory.service";
import { returnCustomerJars } from "@/modules/customers/customer.service";
import { DirectInventoryJarSummary } from "@/modules/jars/jar.schema";

const JARS_STORAGE_KEY = "aquatrack_jars_cache_v3";
const CUSTOMERS_PAGE_SIZE = 12;
const HISTORY_PAGE_SIZE = 15;

type JarTab = "STORE" | "CUSTOMERS" | "HISTORY";

let cachedJarsState: {
  data: DirectInventoryJarSummary;
  timestamp: number;
} | null = null;

function getInitialJarsData(): DirectInventoryJarSummary | null {
  if (cachedJarsState && cachedJarsState.data) {
    return cachedJarsState.data;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(JARS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.data) {
          cachedJarsState = parsed;
          return parsed.data;
        }
      }
    } catch {
      // Ignore cache errors
    }
  }
  return null;
}

export default function JarTrackingInventoryPage() {
  const { addToast } = useToast();
  const initialCache = React.useMemo(() => getInitialJarsData(), []);
  const [summary, setSummary] = React.useState<DirectInventoryJarSummary | null>(initialCache);
  const [loading, setLoading] = React.useState(!initialCache);
  const [refreshing, setRefreshing] = React.useState(false);

  // Mobile-first Tab & Pagination state (Customers is first/default!)
  const [activeTab, setActiveTab] = React.useState<JarTab>("CUSTOMERS");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [customersPage, setCustomersPage] = React.useState(1);
  const [auditFilter, setAuditFilter] = React.useState<"ALL" | "DELIVERY" | "COLLECTION" | "ADJUSTMENT">("ALL");
  const [historyPage, setHistoryPage] = React.useState(1);

  // Stock Adjustment Modal
  const [isAdjustOpen, setIsAdjustOpen] = React.useState(false);
  const [selectedProductId, setSelectedProductId] = React.useState<string>("");
  const [adjustMode, setAdjustMode] = React.useState<"ADD" | "SUBTRACT" | "SET">("ADD");
  const [adjustQty, setAdjustQty] = React.useState<number>(10);
  const [exactQty, setExactQty] = React.useState<number>(0);
  const [adjustReason, setAdjustReason] = React.useState<string>("Physical inventory count verification");
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // Quick Customer Jar Return Modal
  const [isReturnOpen, setIsReturnOpen] = React.useState(false);
  const [customerForReturn, setCustomerForReturn] = React.useState<{
    id: string;
    customer_name: string;
    total_jars: number;
    address?: string;
  } | null>(null);
  const [returnQty, setReturnQty] = React.useState<number>(1);
  const [returnNotes, setReturnNotes] = React.useState<string>("");
  const [isSubmittingReturn, setIsSubmittingReturn] = React.useState(false);

  // Manual Customer Previous/Existing Jars Modal
  const [isCustAdjustOpen, setIsCustAdjustOpen] = React.useState(false);
  const [custAdjustId, setCustAdjustId] = React.useState<string>("");
  const [custAdjustMode, setCustAdjustMode] = React.useState<"ADD" | "SUBTRACT" | "SET">("ADD");
  const [custAdjustQty, setCustAdjustQty] = React.useState<number>(1);
  const [custAdjustNotes, setCustAdjustNotes] = React.useState<string>("");
  const [isSubmittingCustAdjust, setIsSubmittingCustAdjust] = React.useState(false);

  // Refill Empty -> Filled modal & Empty stock adjustment
  const [isRefillOpen, setIsRefillOpen] = React.useState(false);
  const [isEmptyAdjustOpen, setIsEmptyAdjustOpen] = React.useState(false);
  const [emptyAdjustQty, setEmptyAdjustQty] = React.useState(0);
  const [isSavingEmpty, setIsSavingEmpty] = React.useState(false);

  useSubmitLoadingSync(
    isSubmitting,
    "Updating Jar Stock...",
    "স্টোর ইনভেন্টরি আপডেট হচ্ছে..."
  );
  useSubmitLoadingSync(
    isSubmittingReturn,
    "Recording Jar Return...",
    "জার দোকানে জমা হচ্ছে..."
  );
  useSubmitLoadingSync(
    isSubmittingCustAdjust,
    "Updating Customer Jars...",
    "কাস্টমারের জারের হিসাব আপডেট হচ্ছে..."
  );

  // Reference-counted body scroll lock for bottom-sheet modals
  const anyModalOpen = isAdjustOpen || isReturnOpen || isCustAdjustOpen;
  React.useEffect(() => {
    if (!anyModalOpen) return;
    lockBodyScroll();
    return () => unlockBodyScroll();
  }, [anyModalOpen]);

  // Reset pagination when search/filter changes
  React.useEffect(() => {
    setCustomersPage(1);
  }, [searchQuery]);

  React.useEffect(() => {
    setHistoryPage(1);
  }, [auditFilter]);

  // Load live data directly from inventory and customer holdings
  const loadData = React.useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else if (!cachedJarsState) {
      setLoading(true);
    }

    try {
      const res = await getDirectInventoryJarSummary();
      if (res.success && res.data) {
        setSummary(res.data);
        const freshCache = { data: res.data, timestamp: Date.now() };
        cachedJarsState = freshCache;
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(JARS_STORAGE_KEY, JSON.stringify(freshCache));
          } catch {
            // Ignore
          }
        }
      } else if (!cachedJarsState) {
        addToast({
          type: "error",
          title: "Failed to load jar data",
          message: res.error || "Could not retrieve jar stock from inventory.",
        });
      }
    } catch (err: unknown) {
      if (!cachedJarsState) {
        addToast({
          type: "error",
          title: "Connection Error",
          message: err instanceof Error ? err.message : "Failed to connect to database.",
        });
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [addToast]);

  React.useEffect(() => {
    loadData(false);
  }, [loadData]);

  // Open adjustment modal for 20L Jar
  const handleOpenAdjust = (productId?: string) => {
    const targetId = productId || summary?.jarProducts[0]?.id || "";
    setSelectedProductId(targetId);
    const prod = summary?.jarProducts.find((p) => p.id === targetId);
    setExactQty(prod ? prod.quantityOnHand : 0);
    setAdjustQty(10);
    setAdjustMode("ADD");
    setAdjustReason("20L jar physical inventory count verified in store");
    setIsAdjustOpen(true);
  };

  const selectedProduct = summary?.jarProducts.find((p) => p.id === selectedProductId);

  // Submit stock adjustment
  const handleApplyAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;

    const currentQty = selectedProduct?.quantityOnHand ?? 0;
    let delta = 0;

    if (adjustMode === "ADD") {
      if (adjustQty <= 0) {
        addToast({ type: "error", title: "Invalid Quantity", message: "Quantity to add must be greater than zero." });
        return;
      }
      delta = adjustQty;
    } else if (adjustMode === "SUBTRACT") {
      if (adjustQty <= 0) {
        addToast({ type: "error", title: "Invalid Quantity", message: "Quantity to remove must be greater than zero." });
        return;
      }
      if (adjustQty > currentQty) {
        addToast({
          type: "error",
          title: "Cannot Exceed Stock",
          message: `Cannot remove ${adjustQty} jars. Only ${currentQty} are present in store inventory.`,
        });
        return;
      }
      delta = -adjustQty;
    } else {
      if (exactQty < 0) {
        addToast({ type: "error", title: "Invalid Count", message: "Exact count cannot be negative." });
        return;
      }
      delta = exactQty - currentQty;
    }

    if (delta === 0) {
      addToast({ type: "info", title: "No Change", message: "The stock count is already at this number." });
      setIsAdjustOpen(false);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await adjustStock({
        product_id: selectedProductId,
        quantity_delta: delta,
        reason: adjustReason.trim() || "Store inventory stock adjustment",
      });

      if (res.success) {
        addToast({
          type: "success",
          title: "Store Stock Updated (স্টক আপডেট সম্পন্ন)",
          message: `${selectedProduct?.name || "20L Jar"}: ${delta > 0 ? "+" : ""}${delta} updated in Store Inventory.`,
        });
        setIsAdjustOpen(false);
        loadData(true);
      } else {
        addToast({
          type: "error",
          title: "Adjustment Failed",
          message: res.error || "Failed to adjust inventory stock.",
        });
      }
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Error",
        message: err instanceof Error ? err.message : "An unexpected error occurred.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Quick Return Modal
  const openReturnModal = (c: { id: string; customer_name: string; total_jars: number; address?: string }) => {
    setCustomerForReturn(c);
    setReturnQty(c.total_jars > 0 ? (c.total_jars >= 2 ? 2 : 1) : 1);
    setReturnNotes("");
    setIsReturnOpen(true);
  };

  // All customers list (includes customers with 0 jars so owner can add previous jars)
  const allCustomersList = React.useMemo(
    () => summary?.allCustomers || summary?.customersHoldingJars || [],
    [summary?.allCustomers, summary?.customersHoldingJars]
  );

  // Open Manual Customer Jar Adjust Modal
  const openCustAdjustModal = (c?: { id: string; total_jars: number }) => {
    const defaultId = c?.id || allCustomersList[0]?.id || "";
    setCustAdjustId(defaultId);
    setCustAdjustMode("ADD");
    setCustAdjustQty(c ? 1 : 1);
    setCustAdjustNotes("Previous jars holding");
    setIsCustAdjustOpen(true);
  };

  const selectedCustForAdjust = allCustomersList.find((x) => x.id === custAdjustId);

  const handleConfirmCustAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custAdjustId) {
      addToast({ type: "error", title: "Select Customer", message: "Please select a customer first." });
      return;
    }

    setIsSubmittingCustAdjust(true);
    try {
      const res = await adjustCustomerJars({
        customer_id: custAdjustId,
        mode: custAdjustMode,
        quantity: custAdjustQty,
        notes: custAdjustNotes.trim() || undefined,
      });

      if (!res.success || !res.data) {
        addToast({
          type: "error",
          title: "Update Failed",
          message: res.error || "Could not update customer jar count.",
        });
        return;
      }

      addToast({
        type: "success",
        title: "Customer Jars Updated (জারের হিসাব আপডেট হয়েছে)",
        message: `${selectedCustForAdjust?.customer_name || "Customer"}: ${res.data.previous_jars} → ${res.data.new_jars} jars (Store stock unchanged).`,
      });
      setIsCustAdjustOpen(false);
      loadData(true);
    } finally {
      setIsSubmittingCustAdjust(false);
    }
  };

  // Submit Quick Customer Jar Return
  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerForReturn) return;

    if (returnQty <= 0 || returnQty > customerForReturn.total_jars) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: `Quantity must be between 1 and ${customerForReturn.total_jars} jars.`,
      });
      return;
    }

    setIsSubmittingReturn(true);
    try {
      const res = await returnCustomerJars({
        customer_id: customerForReturn.id,
        quantity: returnQty,
        notes: returnNotes.trim() || undefined,
      });

      if (!res.success || !res.data) {
        throw new Error(res.error || "Failed to return jars.");
      }

      addToast({
        type: "success",
        title: "Jars Returned to Store (জার দোকানে জমা হয়েছে)",
        message: `${returnQty} jars collected from ${customerForReturn.customer_name}. Customer balance is now ${res.data.remaining_jars} jars. Added to Store Inventory!`,
      });

      setIsReturnOpen(false);
      loadData(true);
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Jar Return Failed",
        message: err instanceof Error ? err.message : "Could not return jars.",
      });
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  // Filter customers by name, phone, or address
  const filteredCustomers = React.useMemo(() => {
    const list = summary?.customersHoldingJars || [];
    const q = searchQuery.toLowerCase().trim();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.customer_name.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        (c.address || "").toLowerCase().includes(q)
    );
  }, [summary?.customersHoldingJars, searchQuery]);

  const customersTotalPages = Math.max(1, Math.ceil(filteredCustomers.length / CUSTOMERS_PAGE_SIZE));
  const paginatedCustomers = React.useMemo(() => {
    const start = (customersPage - 1) * CUSTOMERS_PAGE_SIZE;
    return filteredCustomers.slice(start, start + CUSTOMERS_PAGE_SIZE);
  }, [filteredCustomers, customersPage]);

  // Filter audit trail records
  const filteredAuditTrail = React.useMemo(() => {
    const list = summary?.auditTrail || [];
    return list.filter((item) => {
      if (auditFilter === "DELIVERY") return item.eventType === "DELIVERY";
      if (auditFilter === "COLLECTION") {
        return item.eventType === "EMPTY_COLLECTION" || item.eventType === "DIRECT_RETURN";
      }
      if (auditFilter === "ADJUSTMENT") {
        return (
          item.eventType === "STOCK_ADJUSTMENT" ||
          item.eventType === "PURCHASE_RECEIPT" ||
          item.eventType === "STAFF_RETURN"
        );
      }
      return true;
    });
  }, [summary?.auditTrail, auditFilter]);

  const historyTotalPages = Math.max(1, Math.ceil(filteredAuditTrail.length / HISTORY_PAGE_SIZE));
  const paginatedAuditTrail = React.useMemo(() => {
    const start = (historyPage - 1) * HISTORY_PAGE_SIZE;
    return filteredAuditTrail.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredAuditTrail, historyPage]);

  const jarProducts = summary?.jarProducts || [];
  const storeStock = summary?.storeInventoryStock ?? summary?.godownStock ?? 0;
  const emptyStock = summary?.emptyStock ?? 0;
  const customerStock = summary?.customerHolding ?? 0;
  const totalTrackedStock = summary?.totalJars ?? storeStock + emptyStock + customerStock;
  const storePercent = totalTrackedStock > 0 ? Math.round((storeStock / totalTrackedStock) * 100) : 0;
  const customerPercent = totalTrackedStock > 0 ? 100 - storePercent : 0;

  if (loading && !summary) {
    return <LoadingState fullPage message="Loading Jar Tracking & Custody..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4 max-w-7xl mx-auto pb-20 sm:pb-12">
      {/* 1. COMPACT ORDERS-MATCHED SKY -> BLUE -> INDIGO HEADER */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 p-3.5 sm:p-5 text-white shadow-md">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[11px] font-bold text-white mb-1.5">
              <Droplets className="h-3.5 w-3.5 text-sky-100 fill-sky-100" />
              <span>জার ট্র্যাকিং ও হিসাব</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white leading-tight">
              20L Jar Tracking
            </h1>
            <p className="text-xs text-sky-100 font-medium mt-0.5">
              See jars in store, with customers &amp; every movement.
            </p>
          </div>

          {/* Compact Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => loadData(true)}
              disabled={refreshing || loading}
              className="h-9 px-3 bg-white/15 hover:bg-white/25 text-white border-white/30 text-xs font-bold rounded-xl cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            <Button
              size="sm"
              onClick={() => handleOpenAdjust()}
              className="h-9 px-3.5 bg-white hover:bg-sky-50 text-blue-700 font-black text-xs rounded-xl shadow-sm cursor-pointer active:scale-95 transition-all"
            >
              <Scale className="h-3.5 w-3.5 mr-1.5" />
              Update Stock
            </Button>
          </div>
        </div>
      </div>

      {/* 2. SINGLE-ROW 4-COLUMN MINI-KPI STRIP (Customers | Filled | Empty | Total 20L) */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab("CUSTOMERS")}
          className={`text-left rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-2 sm:p-3 shadow-sm transition-all cursor-pointer active:scale-[0.98] ${
            activeTab === "CUSTOMERS" ? "ring-2 ring-emerald-300" : ""
          }`}
        >
          <span className="text-[9px] sm:text-[10px] font-black uppercase text-emerald-100 block truncate">
            Customers
          </span>
          <div className="text-lg sm:text-2xl font-black leading-tight mt-0.5 tabular-nums">
            {customerStock.toLocaleString()}
          </div>
          <div className="text-[9px] font-bold text-emerald-100 truncate">গ্রাহকদের</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("STORE")}
          className={`text-left rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white p-2 sm:p-3 shadow-sm transition-all cursor-pointer active:scale-[0.98] ${
            activeTab === "STORE" ? "ring-2 ring-sky-300" : ""
          }`}
        >
          <span className="text-[9px] sm:text-[10px] font-black uppercase text-sky-100 block truncate">
            Filled
          </span>
          <div className="text-lg sm:text-2xl font-black leading-tight mt-0.5 tabular-nums">
            {storeStock.toLocaleString()}
          </div>
          <div className="text-[9px] font-bold text-sky-100 truncate">ভর্তি জার</div>
        </button>

        <button
          type="button"
          onClick={() => setIsRefillOpen(true)}
          className="text-left rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white p-2 sm:p-3 shadow-sm transition-all cursor-pointer active:scale-[0.98]"
        >
          <span className="text-[9px] sm:text-[10px] font-black uppercase text-amber-100 block truncate">
            Empty
          </span>
          <div className="text-lg sm:text-2xl font-black leading-tight mt-0.5 tabular-nums">
            {emptyStock.toLocaleString()}
          </div>
          <div className="text-[9px] font-bold text-amber-100 truncate">খালি (Refill)</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("HISTORY")}
          className={`text-left rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white p-2 sm:p-3 shadow-sm transition-all cursor-pointer active:scale-[0.98] ${
            activeTab === "HISTORY" ? "ring-2 ring-indigo-300" : ""
          }`}
        >
          <span className="text-[9px] sm:text-[10px] font-black uppercase text-indigo-100 block truncate">
            Total 20L
          </span>
          <div className="text-lg sm:text-2xl font-black leading-tight mt-0.5 tabular-nums">
            {totalTrackedStock.toLocaleString()}
          </div>
          <div className="text-[9px] font-bold text-indigo-100 truncate">সর্বমোট</div>
        </button>
      </div>

      {/* 3. CLEAN PILL TAB SWITCHER (Customers -> Store Stock -> History) */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-700/80">
        {[
          {
            id: "CUSTOMERS" as const,
            label: "Customers",
            count: summary?.customersHoldingJars?.length ?? 0,
            icon: Users,
            activeClass: "bg-emerald-600 text-white shadow-sm",
          },
          {
            id: "STORE" as const,
            label: "Store Stock",
            count: jarProducts.length,
            icon: Package,
            activeClass: "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm",
          },
          {
            id: "HISTORY" as const,
            label: "History",
            count: summary?.auditTrail?.length ?? 0,
            icon: History,
            activeClass: "bg-indigo-600 text-white shadow-sm",
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                isActive
                  ? tab.activeClass
                  : "text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-black leading-none ${
                  isActive
                    ? "bg-white/25 text-white"
                    : "bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* 4A. TAB: STORE STOCK */}
      {activeTab === "STORE" && (
        <div className="space-y-3">
          {/* Visual Custody Distribution Bar */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a2335] p-3.5 sm:p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-bold mb-2">
              <span className="text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                <Droplets className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                Where are your {totalTrackedStock} Jars?
              </span>
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {summary?.warehouseName || "Store Inventory"}
              </span>
            </div>

            <div className="h-3 w-full rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 flex">
              <div
                className="bg-gradient-to-r from-sky-500 to-blue-600 transition-all duration-300"
                style={{ width: `${storePercent}%` }}
                title={`In Store: ${storeStock}`}
              />
              <div
                className="bg-emerald-500 transition-all duration-300"
                style={{ width: `${customerPercent}%` }}
                title={`With Customers: ${customerStock}`}
              />
            </div>

            <div className="flex items-center justify-between mt-2 text-[11px] font-bold">
              <span className="text-sky-700 dark:text-sky-300 flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500 inline-block" />
                In Store: {storeStock} ({storePercent}%)
              </span>
              <span className="text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 inline-block" />
                Customers: {customerStock} ({customerPercent}%)
              </span>
            </div>
          </div>

          {/* 20L Jar Product Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {jarProducts.map((p) => {
              const qty = p.quantityOnHand;
              const isEmpty = qty <= 0;
              const isLow = qty > 0 && qty <= 10;
              const statusLabel = isEmpty ? "Empty" : isLow ? "Low Stock" : "In Stock";
              const statusBadgeClass = isEmpty
                ? "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                : isLow
                ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                : "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300";
              const borderAccent = isEmpty
                ? "border-l-rose-500"
                : isLow
                ? "border-l-amber-500"
                : "border-l-sky-500";

              return (
                <div
                  key={p.id}
                  className={`rounded-2xl border border-slate-200 dark:border-slate-700/80 border-l-4 ${borderAccent} bg-white dark:bg-[#1a2335] p-4 shadow-sm flex flex-col justify-between gap-3`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300">
                        {p.sku || "JAR-20L"}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${statusBadgeClass}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white leading-snug">
                      {p.name}
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                      Reusable 20L Jar Asset • Small bottles excluded
                    </p>
                  </div>

                  <div className="rounded-xl bg-sky-50 dark:bg-[#111827] border border-sky-100 dark:border-slate-700/80 p-3 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 text-center text-white">
                      <div className="rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 p-2.5">
                        <span className="text-[10px] font-black uppercase text-sky-100 block">
                          Filled (ভর্তি)
                        </span>
                        <span className="text-2xl font-black tabular-nums block">
                          {qty}
                        </span>
                      </div>
                      <div className="rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 p-2.5">
                        <span className="text-[10px] font-black uppercase text-amber-100 block">
                          Empty (খালি)
                        </span>
                        <span className="text-2xl font-black tabular-nums block">
                          {p.emptyQuantity ?? 0}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <Button
                        size="sm"
                        onClick={() => setIsRefillOpen(true)}
                        className="h-9 px-2 text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-xl cursor-pointer"
                      >
                        <Droplets className="h-3.5 w-3.5 mr-1" />
                        Refill
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          setEmptyAdjustQty(p.emptyQuantity ?? 0);
                          setIsEmptyAdjustOpen(true);
                        }}
                        className="h-9 px-2 text-xs font-black bg-amber-500 hover:bg-amber-600 text-white rounded-xl cursor-pointer"
                      >
                        Set Empty
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => handleOpenAdjust(p.id)}
                        className="h-9 px-2 text-xs font-black bg-gradient-to-r from-sky-500 to-blue-600 text-white rounded-xl cursor-pointer"
                      >
                        <Scale className="h-3.5 w-3.5 mr-1" />
                        Filled
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}

            {jarProducts.length === 0 && !loading && (
              <div className="col-span-full py-10 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#1a2335] p-6">
                <Package className="h-9 w-9 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  No 20L jar products found in inventory.
                </p>
              </div>
            )}
          </div>

          {/* Quick Jump Shortcut to Customers with Jars */}
          {(summary?.customersHoldingJars?.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("CUSTOMERS")}
              className="w-full rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 flex items-center justify-between text-left cursor-pointer hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 transition-all"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black text-emerald-900 dark:text-emerald-200 truncate">
                    {summary?.customersHoldingJars.length} Customers hold {customerStock} Jars
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Tap to see names &amp; collect returns
                  </div>
                </div>
              </div>
              <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 shrink-0 ml-2">
                View →
              </span>
            </button>
          )}
        </div>
      )}

      {/* 4B. TAB: CUSTOMERS HOLDING JARS */}
      {activeTab === "CUSTOMERS" && (
        <div className="space-y-3">
          {/* Compact Search Bar + Add Previous Jars Button */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a2335] p-2.5 shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Search customer, phone, area (নাম বা ফোন)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-10 text-sm rounded-xl bg-slate-50 dark:bg-[#111827] border-slate-200 dark:border-slate-700"
                />
              </div>
              {searchQuery && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSearchQuery("")}
                  className="h-10 px-3 text-xs font-bold rounded-xl shrink-0"
                >
                  Clear
                </Button>
              )}
            </div>

            <Button
              type="button"
              size="sm"
              onClick={() => openCustAdjustModal()}
              className="h-10 px-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-xs shadow-sm gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <Plus className="h-3.5 w-3.5 stroke-[3]" />
              Add Prev. Jars
            </Button>
          </div>

          {/* Customer Cards Grid */}
          {paginatedCustomers.length > 0 ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {paginatedCustomers.map((c) => {
                  const isHigh = c.total_jars >= 5;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-2xl border border-slate-200 dark:border-slate-700/80 border-l-4 ${
                        isHigh ? "border-l-amber-500" : "border-l-emerald-500"
                      } bg-white dark:bg-[#1a2335] p-3.5 shadow-sm flex flex-col justify-between gap-3`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center font-black text-sm shrink-0">
                              {c.customer_name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-black text-sm text-slate-900 dark:text-white leading-snug truncate">
                                {c.customer_name}
                              </h4>
                              {c.phone ? (
                                <a
                                  href={`tel:${c.phone}`}
                                  className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline mt-0.5"
                                >
                                  <Phone className="h-3 w-3 shrink-0" />
                                  <span>{c.phone}</span>
                                </a>
                              ) : (
                                <span className="text-[11px] text-slate-400">No Phone</span>
                              )}
                            </div>
                          </div>

                          {/* Bold Jar Count Pill */}
                          <div
                            className={`rounded-xl px-2.5 py-1.5 text-center shrink-0 border ${
                              isHigh
                                ? "bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-800/70 dark:text-amber-300"
                                : "bg-sky-50 border-sky-200 text-sky-800 dark:bg-sky-950/40 dark:border-sky-800/70 dark:text-sky-300"
                            }`}
                          >
                            <span className="text-[9px] font-black uppercase tracking-wider block leading-none">
                              At House
                            </span>
                            <span className="text-base font-black leading-tight tabular-nums">
                              {c.total_jars}{" "}
                              <span className="text-[10px] font-bold">
                                {c.total_jars === 1 ? "Jar" : "Jars"}
                              </span>
                            </span>
                          </div>
                        </div>

                        {c.address && (
                          <div className="flex items-start gap-1.5 mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <p className="line-clamp-1">{c.address}</p>
                          </div>
                        )}
                      </div>

                      {/* Touch-Friendly 1-Tap Action Row */}
                      <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-700/60">
                        <Button
                          size="sm"
                          onClick={() => openReturnModal(c)}
                          className="h-9 px-2 text-xs font-black bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl cursor-pointer active:scale-95 transition-all gap-1"
                        >
                          <Droplets className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">Return</span>
                        </Button>

                        <Button
                          size="sm"
                          onClick={() => openCustAdjustModal(c)}
                          className="h-9 px-2 text-xs font-black bg-amber-500 hover:bg-amber-600 text-white rounded-xl cursor-pointer active:scale-95 transition-all gap-1"
                          title="Add or adjust previous jars for this customer"
                        >
                          <Pencil className="h-3 w-3 shrink-0" />
                          <span className="truncate">Add</span>
                        </Button>

                        <Link href={`/orders?customerId=${c.id}&create=true`} className="block">
                          <Button
                            size="sm"
                            className="w-full h-9 px-2 text-xs font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl cursor-pointer active:scale-95 transition-all gap-1"
                          >
                            <Plus className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">Order</span>
                          </Button>
                        </Link>

                        <Link href={`/customers?customerId=${c.id}`} className="block">
                          <Button
                            size="sm"
                            variant="outline"
                            className="w-full h-9 px-2 text-xs font-bold rounded-xl cursor-pointer gap-1 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200"
                          >
                            <BookOpen className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">Khata</span>
                          </Button>
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a2335] px-2">
                <Pagination
                  currentPage={customersPage}
                  totalPages={customersTotalPages}
                  totalItems={filteredCustomers.length}
                  pageSize={CUSTOMERS_PAGE_SIZE}
                  onPageChange={setCustomersPage}
                />
              </div>
            </>
          ) : (
            <div className="py-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 bg-white dark:bg-[#1a2335]">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-2" />
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {searchQuery ? "No matching customers found" : "All Jars Reconciled in Store!"}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                {searchQuery
                  ? "Try searching with a different name or phone number."
                  : "No customer currently has outstanding uncollected jars."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* 4C. TAB: MOVEMENT & AUDIT HISTORY (Natural Page Scroll — No Inner Scroll Trap) */}
      {activeTab === "HISTORY" && (
        <div className="space-y-3">
          {/* Compact Horizontal Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {[
              { id: "ALL", label: "All (সব)" },
              { id: "DELIVERY", label: "Delivered (দেওয়া)" },
              { id: "COLLECTION", label: "Returned (ফেরত)" },
              { id: "ADJUSTMENT", label: "Stock Updates" },
            ].map((f) => {
              const isActive = auditFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAuditFilter(f.id as typeof auditFilter)}
                  className={`py-2 px-3 rounded-xl text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer border shrink-0 ${
                    isActive
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white border-transparent shadow-sm"
                      : "bg-white dark:bg-[#1a2335] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {paginatedAuditTrail.length === 0 ? (
            <div className="py-12 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 bg-white dark:bg-[#1a2335]">
              <History className="h-9 w-9 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No movements recorded for this filter.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {paginatedAuditTrail.map((item) => {
                  const isDelivery = item.eventType === "DELIVERY";
                  const isCollection =
                    item.eventType === "EMPTY_COLLECTION" || item.eventType === "DIRECT_RETURN";
                  const isPurchase = item.eventType === "PURCHASE_RECEIPT";
                  const isStaffReturn = item.eventType === "STAFF_RETURN";

                  const leftBorder = isDelivery
                    ? "border-l-sky-500"
                    : isCollection || isStaffReturn
                    ? "border-l-emerald-500"
                    : isPurchase
                    ? "border-l-indigo-500"
                    : "border-l-amber-500";

                  const badgeClass = isDelivery
                    ? "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300"
                    : isCollection
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                    : isPurchase
                    ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300"
                    : isStaffReturn
                    ? "bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-300"
                    : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300";

                  const badgeLabel = isDelivery
                    ? "Delivered"
                    : item.eventType === "DIRECT_RETURN"
                    ? "Direct Return"
                    : isCollection
                    ? "Empty Collected"
                    : isPurchase
                    ? "Purchase In"
                    : isStaffReturn
                    ? "Staff Return"
                    : "Stock Update";

                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border border-slate-200 dark:border-slate-700/80 border-l-4 ${leftBorder} bg-white dark:bg-[#1a2335] p-3.5 shadow-sm flex items-start justify-between gap-3`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black ${badgeClass}`}
                          >
                            {isDelivery ? (
                              <Truck className="h-3 w-3" />
                            ) : isCollection ? (
                              <ArrowDownLeft className="h-3 w-3" />
                            ) : isPurchase ? (
                              <Package className="h-3 w-3" />
                            ) : isStaffReturn ? (
                              <Store className="h-3 w-3" />
                            ) : (
                              <Scale className="h-3 w-3" />
                            )}
                            {badgeLabel}
                          </span>

                          {item.orderNumber && (
                            <span className="text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-md">
                              {item.orderNumber}
                            </span>
                          )}
                        </div>

                        {item.customerName && (
                          <div className="font-black text-sm text-slate-900 dark:text-white leading-snug truncate">
                            {item.customerName}
                          </div>
                        )}

                        <div className="flex items-center gap-2.5 flex-wrap text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatISTDateTime(item.timestamp)}
                          </span>

                          {item.staffName && (
                            <span>
                              Staff: <strong className="text-slate-700 dark:text-slate-200">{item.staffName}</strong>
                            </span>
                          )}
                        </div>

                        {item.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 italic line-clamp-1">
                            &ldquo;{item.notes}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Quantity Impact Badge */}
                      <div className="text-right shrink-0">
                        <div
                          className={`inline-flex items-baseline gap-1 px-2.5 py-1.5 rounded-xl font-black border ${
                            isDelivery
                              ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/70"
                              : isCollection || isPurchase || isStaffReturn
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/70"
                              : "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/70"
                          }`}
                        >
                          <span className="text-base font-black tabular-nums">
                            {isDelivery ? `-${item.quantity}` : `+${item.quantity}`}
                          </span>
                          <span className="text-[10px] font-bold">Jars</span>
                        </div>
                        <span className="block text-[9px] font-bold text-slate-400 mt-0.5">
                          {isDelivery ? "To Customer" : "To Store"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a2335] px-2">
                <Pagination
                  currentPage={historyPage}
                  totalPages={historyTotalPages}
                  totalItems={filteredAuditTrail.length}
                  pageSize={HISTORY_PAGE_SIZE}
                  onPageChange={setHistoryPage}
                />
              </div>
            </>
          )}
        </div>
      )}

      {/* 5. QUICK CUSTOMER RETURN MODAL (Mobile Bottom Sheet) */}
      {isReturnOpen && customerForReturn && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => !isSubmittingReturn && setIsReturnOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1a2335] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Bottom Sheet Gradient Header */}
            <div className="bg-gradient-to-r from-emerald-500 to-teal-600 p-4 text-white shrink-0">
              <div className="w-10 h-1 bg-white/40 rounded-full mx-auto mb-2.5 sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-white/20">
                    <Droplets className="h-5 w-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-base leading-tight truncate">
                      Collect Returned Jars
                    </h3>
                    <p className="text-[11px] font-semibold text-emerald-100">
                      জার ফেরত নিন • Added to store stock
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsReturnOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleConfirmReturn} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">Customer:</span>
                  <span className="font-black text-slate-900 dark:text-white truncate">
                    {customerForReturn.customer_name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Jars at House:
                  </span>
                  <span className="font-black text-emerald-700 dark:text-emerald-300 text-sm">
                    {customerForReturn.total_jars} Jars
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Quantity Collected (কয়টি ফেরত) *
                  </label>
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    Max: {customerForReturn.total_jars}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setReturnQty((q) => Math.max(1, q - 1))}
                    disabled={returnQty <= 1}
                    className="h-11 w-11 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-black text-lg flex items-center justify-center disabled:opacity-40 cursor-pointer"
                  >
                    −
                  </button>
                  <Input
                    type="number"
                    min={1}
                    max={customerForReturn.total_jars}
                    value={returnQty}
                    onChange={(e) =>
                      setReturnQty(
                        Math.min(customerForReturn.total_jars, Math.max(1, Number(e.target.value)))
                      )
                    }
                    className="h-11 text-center text-lg font-black"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setReturnQty((q) => Math.min(customerForReturn.total_jars, q + 1))
                    }
                    disabled={returnQty >= customerForReturn.total_jars}
                    className="h-11 w-11 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-black text-lg flex items-center justify-center disabled:opacity-40 cursor-pointer"
                  >
                    +
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex gap-2">
                  {[1, 2, 3, 5]
                    .filter((n) => n <= customerForReturn.total_jars)
                    .map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setReturnQty(num)}
                        className={`flex-1 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          returnQty === num
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => setReturnQty(customerForReturn.total_jars)}
                    className="flex-1 py-1.5 rounded-xl text-xs font-black bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 cursor-pointer"
                  >
                    All ({customerForReturn.total_jars})
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Notes (ঐচ্ছিক মন্তব্য)
                </label>
                <Input
                  value={returnNotes}
                  onChange={(e) => setReturnNotes(e.target.value)}
                  placeholder="e.g. Returned to store / collected by staff"
                  className="text-sm h-10"
                />
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsReturnOpen(false)}
                  disabled={isSubmittingReturn}
                  className="h-11 px-4 rounded-xl text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmittingReturn}
                  className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl shadow-sm cursor-pointer"
                >
                  {isSubmittingReturn
                    ? "Depositing..."
                    : `Confirm Return (+${returnQty} to Stock)`}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. STOCK ADJUSTMENT MODAL (Mobile Bottom Sheet) */}
      {isAdjustOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => !isSubmitting && setIsAdjustOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1a2335] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Bottom Sheet Gradient Header */}
            <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 p-4 text-white shrink-0">
              <div className="w-10 h-1 bg-white/40 rounded-full mx-auto mb-2.5 sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-white/20">
                    <Scale className="h-5 w-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-base leading-tight truncate">
                      Update Jar Stock
                    </h3>
                    <p className="text-[11px] font-semibold text-sky-100">
                      ইনভেন্টরি স্টক পরিবর্তন • 20L Jars
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAdjustOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleApplyAdjustment} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              {/* Product Selector */}
              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                  Select 20L Jar Product
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => {
                    setSelectedProductId(e.target.value);
                    const prod = summary?.jarProducts.find((p) => p.id === e.target.value);
                    setExactQty(prod ? prod.quantityOnHand : 0);
                  }}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] px-3 text-sm font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-sky-500"
                >
                  {jarProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (In Store: {p.quantityOnHand})
                    </option>
                  ))}
                </select>
              </div>

              {/* Adjustment Mode Selector */}
              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1.5 block">
                  Action (কী পরিবর্তন করবেন?)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustMode("ADD")}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      adjustMode === "ADD"
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#111827]"
                    }`}
                  >
                    + Add (যোগ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustMode("SUBTRACT")}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      adjustMode === "SUBTRACT"
                        ? "bg-rose-600 border-rose-600 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#111827]"
                    }`}
                  >
                    − Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustMode("SET")}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      adjustMode === "SET"
                        ? "bg-sky-600 border-sky-600 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#111827]"
                    }`}
                  >
                    = Set Exact
                  </button>
                </div>
              </div>

              {/* Quantity Input */}
              {adjustMode === "SET" ? (
                <div>
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                    Exact Physical Count in Store
                  </label>
                  <Input
                    type="number"
                    min={0}
                    value={exactQty}
                    onChange={(e) => setExactQty(Number(e.target.value))}
                    className="h-11 text-lg font-black text-center"
                  />
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1 block">
                    Current system count:{" "}
                    <strong className="text-slate-800 dark:text-white">
                      {selectedProduct?.quantityOnHand ?? 0}
                    </strong>
                    . Difference auto-calculated.
                  </span>
                </div>
              ) : (
                <div>
                  <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                    Quantity to {adjustMode === "ADD" ? "Add" : "Remove"}
                  </label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAdjustQty((q) => Math.max(1, q - 5))}
                      className="h-11 w-12 text-xs font-black rounded-xl"
                    >
                      -5
                    </Button>
                    <Input
                      type="number"
                      min={1}
                      value={adjustQty}
                      onChange={(e) => setAdjustQty(Number(e.target.value))}
                      className="h-11 text-lg font-black text-center"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAdjustQty((q) => q + 5)}
                      className="h-11 w-12 text-xs font-black rounded-xl"
                    >
                      +5
                    </Button>
                  </div>
                  <div className="flex gap-2 mt-2">
                    {[5, 10, 20, 50].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setAdjustQty(num)}
                        className="flex-1 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Reason Input */}
              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                  Reason (কারণ)
                </label>
                <Input
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Physical count reconciliation in store"
                  className="text-sm h-10"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAdjustOpen(false)}
                  disabled={isSubmitting}
                  className="h-11 px-4 rounded-xl text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 h-11 text-xs font-black bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white rounded-xl shadow-sm cursor-pointer"
                >
                  {isSubmitting ? "Updating..." : "Save Stock Adjustment"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. MANUAL CUSTOMER PREVIOUS / EXISTING JARS MODAL (Mobile Bottom Sheet) */}
      {isCustAdjustOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => !isSubmittingCustAdjust && setIsCustAdjustOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1a2335] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-amber-500 to-orange-500 p-4 text-white shrink-0">
              <div className="w-10 h-1 bg-white/40 rounded-full mx-auto mb-2.5 sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-white/20">
                    <Users className="h-5 w-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-black text-base leading-tight truncate">
                      Add / Edit Customer Jars
                    </h3>
                    <p className="text-[11px] font-semibold text-amber-100">
                      আগের জার যোগ বা পরিবর্তন করুন (Store stock unchanged)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCustAdjustOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleConfirmCustAdjust} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                  Select Customer
                </label>
                <select
                  value={custAdjustId}
                  onChange={(e) => setCustAdjustId(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#111827] px-3 text-sm font-bold text-slate-900 dark:text-white focus:ring-2 focus:ring-amber-500"
                  required
                >
                  {allCustomersList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customer_name} (Now: {c.total_jars} jars)
                    </option>
                  ))}
                </select>
                {selectedCustForAdjust && (
                  <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 mt-1">
                    Current jars at house: {selectedCustForAdjust.total_jars} jars
                  </p>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1.5 block">
                  Action (কী করতে চান?)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setCustAdjustMode("ADD")}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      custAdjustMode === "ADD"
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#111827]"
                    }`}
                  >
                    + Add (যোগ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustAdjustMode("SUBTRACT")}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      custAdjustMode === "SUBTRACT"
                        ? "bg-rose-600 border-rose-600 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#111827]"
                    }`}
                  >
                    − Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustAdjustMode("SET")}
                    className={`py-2.5 px-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                      custAdjustMode === "SET"
                        ? "bg-amber-500 border-amber-500 text-white"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#111827]"
                    }`}
                  >
                    = Set Exact
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                  {custAdjustMode === "SET"
                    ? "Exact Total Jars at Customer"
                    : custAdjustMode === "ADD"
                    ? "Previous / Extra Jars to Add"
                    : "Jars to Remove"}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCustAdjustQty((q) =>
                        custAdjustMode === "SET" ? Math.max(0, q - 1) : Math.max(1, q - 1)
                      )
                    }
                    className="h-11 w-11 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-black text-lg flex items-center justify-center cursor-pointer"
                  >
                    −
                  </button>
                  <Input
                    type="number"
                    min={custAdjustMode === "SET" ? 0 : 1}
                    value={custAdjustQty}
                    onChange={(e) =>
                      setCustAdjustQty(
                        Math.max(
                          custAdjustMode === "SET" ? 0 : 1,
                          parseInt(e.target.value, 10) || 0
                        )
                      )
                    }
                    className="h-11 text-lg font-black text-center"
                  />
                  <button
                    type="button"
                    onClick={() => setCustAdjustQty((q) => q + 1)}
                    className="h-11 w-11 rounded-2xl bg-amber-500 text-white font-black text-lg flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>
                <div className="flex gap-2 mt-2">
                  {[1, 2, 3, 5, 10].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setCustAdjustQty(num)}
                      className="flex-1 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-800 dark:text-slate-100 mb-1 block">
                  Notes (Optional)
                </label>
                <Input
                  value={custAdjustNotes}
                  onChange={(e) => setCustAdjustNotes(e.target.value)}
                  placeholder="e.g. 3 old jars already at customer house"
                  className="text-sm h-10"
                />
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCustAdjustOpen(false)}
                  disabled={isSubmittingCustAdjust}
                  className="h-11 px-4 rounded-xl text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmittingCustAdjust}
                  className="flex-1 h-11 text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white rounded-xl shadow-sm cursor-pointer"
                >
                  {isSubmittingCustAdjust ? "Saving..." : "Save Customer Jars"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Refill 20L Local Jars Modal */}
      <RefillJarsModal
        isOpen={isRefillOpen}
        onClose={() => setIsRefillOpen(false)}
        productId={jarProducts[0]?.id}
        productName={jarProducts[0]?.name || "20ltr local jar"}
        filledCount={storeStock}
        emptyCount={emptyStock}
        defaultLogToWorkLog={false}
        onSuccess={() => loadData(true)}
      />

      {/* Set Exact Empty Jars Modal */}
      {isEmptyAdjustOpen && jarProducts[0] && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => !isSavingEmpty && setIsEmptyAdjustOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1a2335] border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-amber-500 to-orange-500 p-4 text-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-base">Set Empty Jars (খালি জার)</h3>
                <p className="text-[11px] text-amber-100">{jarProducts[0].name}</p>
              </div>
              <button type="button" onClick={() => setIsEmptyAdjustOpen(false)} className="p-1 rounded-lg bg-white/20 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setIsSavingEmpty(true);
                try {
                  const res = await adjustEmptyJarStock({
                    productId: jarProducts[0].id,
                    mode: "SET",
                    quantity: emptyAdjustQty,
                  });
                  if (!res.success) {
                    addToast({ type: "error", title: "Update Failed", message: res.error || "Failed." });
                    return;
                  }
                  addToast({ type: "success", title: "Empty Jars Updated", message: `Empty stock set to ${emptyAdjustQty}.` });
                  setIsEmptyAdjustOpen(false);
                  loadData(true);
                } finally {
                  setIsSavingEmpty(false);
                }
              }}
              className="p-4 space-y-3"
            >
              <Input
                type="number"
                min={0}
                value={emptyAdjustQty}
                onChange={(e) => setEmptyAdjustQty(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="h-11 text-center text-lg font-black"
              />
              <Button
                type="submit"
                disabled={isSavingEmpty}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black cursor-pointer"
              >
                {isSavingEmpty ? "Saving..." : "Save Empty Count"}
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
