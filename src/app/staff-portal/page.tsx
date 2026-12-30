"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Truck,
  Droplets,
  Package,
  RotateCcw,
  DollarSign,
  Phone,
  MapPin,
  CheckCircle2,
  Calendar,
  RefreshCw,
  LogOut,
  Clock,
  CreditCard,
  Boxes,
  Users,
  BookOpen,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { getStaffAssignedDeliveries, executeDeliveryStop } from "@/modules/orders/order.service";
import { getCurrentUserProfile } from "@/modules/staff/staff.service";
import {
  getStaffCustomerSummaries,
  collectCustomerDueAsStaff,
  collectCustomerJarsAsStaff,
  StaffCustomerCardItem,
} from "@/modules/staff/staff-portal.service";
import { StaffCustomerKhataModal } from "@/components/staff/StaffCustomerKhataModal";
import { StaffSalaryLedgerView } from "@/components/staff/StaffSalaryLedgerView";
import { returnStaffJarsToStock, getLocalJarBalances } from "@/modules/jars/jar.service";
import { RefillJarsModal } from "@/components/jars/RefillJarsModal";
import { QuickWorkCountModal, QuickWorkKind } from "@/components/worklogs/QuickWorkCountModal";
import { PageHelpButton } from "@/components/help/PageHelpButton";
import { OrderRecord } from "@/modules/orders/order.schema";
import { StaffRecord } from "@/modules/staff/staff.schema";
import { formatCurrency } from "@/lib/utils";
import { formatISTTime, getISTDateString } from "@/lib/ist";
import { signOutAndReplaceLogin } from "@/lib/auth/logout";

export default function StaffPortalPage() {
  const router = useRouter();
  const { addToast } = useToast();

  const [staffProfile, setStaffProfile] = React.useState<StaffRecord | null>(null);
  const [selectedDate, setSelectedDate] = React.useState<string>(() =>
    getISTDateString()
  );
  const [orders, setOrders] = React.useState<OrderRecord[]>([]);
  const [customersList, setCustomersList] = React.useState<StaffCustomerCardItem[]>([]);
  const [customerSearch, setCustomerSearch] = React.useState("");
  const [khataCustomerId, setKhataCustomerId] = React.useState<string | null>(null);
  const [dueModalCustomer, setDueModalCustomer] = React.useState<StaffCustomerCardItem | null>(null);
  const [dueAmount, setDueAmount] = React.useState<string>("");
  const [dueMethod, setDueMethod] = React.useState<"CASH" | "UPI">("CASH");
  const [dueNotes, setDueNotes] = React.useState("");
  const [isCollectingDue, setIsCollectingDue] = React.useState(false);

  // Collect Jar from Customer Modal (Customers tab)
  const [jarModalCustomer, setJarModalCustomer] = React.useState<StaffCustomerCardItem | null>(null);
  const [jarCollectQty, setJarCollectQty] = React.useState<number>(1);
  const [jarCollectNotes, setJarCollectNotes] = React.useState("");
  const [isCollectingJar, setIsCollectingJar] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [activeSection, setActiveSection] = React.useState<"deliveries" | "customers" | "salary">("deliveries");

  // Delivery Modal State
  const [orderToDeliver, setOrderToDeliver] = React.useState<OrderRecord | null>(null);
  const [deliverQty, setDeliverQty] = React.useState<number>(1);
  const [emptyCollected, setEmptyCollected] = React.useState<number>(0);
  const [amountCollected, setAmountCollected] = React.useState<number>(0);
  const [paymentMethod, setPaymentMethod] = React.useState<"CASH" | "UPI" | "CREDIT">("CASH");
  const [deliveryNotes, setDeliveryNotes] = React.useState<string>("");
  const [isDelivering, setIsDelivering] = React.useState(false);

  // Refill Empty -> Filled 20L local jars state
  const [localJarBal, setLocalJarBal] = React.useState<{
    productId: string;
    productName: string;
    filled: number;
    empty: number;
  } | null>(null);
  const [isRefillModalOpen, setIsRefillModalOpen] = React.useState(false);
  const [workLogRefreshKey, setWorkLogRefreshKey] = React.useState(0);
  const [quickWorkKind, setQuickWorkKind] = React.useState<QuickWorkKind | null>(null);

  // Return Jars to Stock Modal State
  const [isReturnModalOpen, setIsReturnModalOpen] = React.useState(false);
  const [returnQty, setReturnQty] = React.useState<number>(1);
  const [returnNotes, setReturnNotes] = React.useState<string>("");
  const [isSubmittingReturn, setIsSubmittingReturn] = React.useState(false);

  const openReturnModal = (defaultQty?: number) => {
    setReturnQty(defaultQty && defaultQty > 0 ? defaultQty : 1);
    setReturnNotes("");
    setIsReturnModalOpen(true);
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffProfile?.id || returnQty <= 0) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: "Enter at least 1 jar to return to godown stock.",
      });
      return;
    }
    setIsSubmittingReturn(true);
    try {
      const res = await returnStaffJarsToStock({
        staff_id: staffProfile.id,
        quantity: returnQty,
        notes: returnNotes || `Driver ${staffProfile.full_name} returned jars to godown`,
      });
      if (!res.success) {
        throw new Error(res.error || "Failed to return jars to stock.");
      }
      addToast({
        type: "success",
        title: "Stock Updated / স্টকে জমা সম্পন্ন",
        message: `${returnQty} jars returned to Godown Stock successfully.`,
      });
      setIsReturnModalOpen(false);
      loadData(selectedDate);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to return jars to stock.";
      addToast({ type: "error", title: "Stock Return Failed", message: msg });
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  // Load staff profile, daily deliveries, and read-only customer balances
  const loadData = React.useCallback(async (targetDate: string) => {
    setIsLoading(true);
    try {
      const [profRes, ordRes, custRes, jarBalRes] = await Promise.all([
        getCurrentUserProfile(),
        getStaffAssignedDeliveries(targetDate),
        getStaffCustomerSummaries(),
        getLocalJarBalances(),
      ]);

      if (profRes.success && profRes.data) {
        setStaffProfile(profRes.data);
      }
      if (ordRes.success && ordRes.data) {
        setOrders(ordRes.data);
      }
      if (custRes.success && custRes.data) {
        setCustomersList(custRes.data);
      }
      if (jarBalRes.success && jarBalRes.data) {
        setLocalJarBal(jarBalRes.data);
      }
    } catch {
      // Fallback
    } finally {
      setIsLoading(false);
    }
  }, []);

  const customerMap = React.useMemo(() => {
    const map = new Map<string, StaffCustomerCardItem>();
    for (const c of customersList) map.set(c.id, c);
    return map;
  }, [customersList]);

  const filteredCustomers = React.useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customersList;
    return customersList.filter(
      (c) =>
        c.contact_name.toLowerCase().includes(q) ||
        (c.business_name || "").toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customersList, customerSearch]);

  const handleConfirmDueCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dueModalCustomer) return;
    const amt = Number(dueAmount) || 0;
    if (amt <= 0) {
      addToast({ type: "error", title: "Invalid Amount", message: "Enter an amount greater than zero." });
      return;
    }
    setIsCollectingDue(true);
    try {
      const res = await collectCustomerDueAsStaff({
        customerId: dueModalCustomer.id,
        amount: amt,
        paymentMethod: dueMethod,
        notes: dueNotes.trim() || undefined,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Collection Failed", message: res.error || "Could not record payment." });
        return;
      }
      addToast({
        type: "success",
        title: "Due Collected! / বাকি আদায় সম্পন্ন",
        message: `Collected ${formatCurrency(amt)}. New due: ${formatCurrency(res.data.newBalance)}.`,
      });
      setDueModalCustomer(null);
      await loadData(selectedDate);
    } finally {
      setIsCollectingDue(false);
    }
  };

  const handleConfirmJarCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jarModalCustomer) return;
    if (jarCollectQty <= 0 || jarCollectQty > jarModalCustomer.total_jars_holding) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: `Enter between 1 and ${jarModalCustomer.total_jars_holding} jars.`,
      });
      return;
    }
    setIsCollectingJar(true);
    try {
      const res = await collectCustomerJarsAsStaff({
        customerId: jarModalCustomer.id,
        quantity: jarCollectQty,
        notes: jarCollectNotes.trim() || undefined,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Collection Failed", message: res.error || "Could not collect jars." });
        return;
      }
      addToast({
        type: "success",
        title: "Jars Collected! / জার সংগ্রহ সম্পন্ন",
        message: `Collected ${res.data.returnedQuantity} jars. Remaining at customer: ${res.data.remainingJars}.`,
      });
      setJarModalCustomer(null);
      await loadData(selectedDate);
    } finally {
      setIsCollectingJar(false);
    }
  };

  React.useEffect(() => {
    loadData(selectedDate);
  }, [loadData, selectedDate]);

  // Open delivery execution modal
  const openDeliveryModal = (order: OrderRecord) => {
    setOrderToDeliver(order);
    const hasReusableJars = Boolean(order.items && order.items.some((it) => it.is_reusable_jar));
    const jarQty = order.items
      ? order.items.filter((it) => it.is_reusable_jar).reduce((s, it) => s + (it.quantity || 0), 0)
      : 0;
    const totalOrderQty = order.items?.reduce((s, it) => s + (it.quantity || 0), 0) || 1;

    setDeliverQty(hasReusableJars ? jarQty : totalOrderQty);
    setEmptyCollected(hasReusableJars ? jarQty : 0);
    setAmountCollected(order.total_amount);
    setPaymentMethod("CASH");
    setDeliveryNotes("");
  };

  // Submit delivery
  const handleConfirmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderToDeliver) return;

    const hasReusableJars = Boolean(orderToDeliver.items && orderToDeliver.items.some((it) => it.is_reusable_jar));
    const jarsDelivered = hasReusableJars ? deliverQty : 0;
    const customerHolding = orderToDeliver.customer_jars_holding ?? 0;
    const jarsCollected = hasReusableJars || customerHolding > 0 ? emptyCollected : 0;

    if (hasReusableJars && deliverQty < 0) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: "Delivered jars quantity cannot be negative.",
      });
      return;
    }

    if (emptyCollected < 0) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: "Collected empty jars count cannot be negative.",
      });
      return;
    }

    if (amountCollected < 0) {
      addToast({
        type: "error",
        title: "Invalid Amount",
        message: "Payment collection amount cannot be negative.",
      });
      return;
    }

    setIsDelivering(true);
    try {
      const totalCollected = paymentMethod === "CREDIT" ? 0 : Math.max(0, Number(amountCollected) || 0);
      const orderBill = Math.max(0, Number(orderToDeliver.total_amount) || 0);
      const forOrder = Math.min(totalCollected, orderBill);
      const extraForPrevDue = Math.max(0, Math.round((totalCollected - forOrder) * 100) / 100);

      const res = await executeDeliveryStop({
        order_id: orderToDeliver.id,
        actual_quantity_delivered: jarsDelivered,
        empty_jars_collected: jarsCollected,
        damaged_jars_collected: 0,
        amount_collected: forOrder,
        payment_method: paymentMethod,
        delivery_notes: deliveryNotes.trim() || undefined,
      });

      if (!res.success) {
        throw new Error(res.error || "Failed to record delivery.");
      }

      // If customer paid extra toward previous due, record that cleanly against customer balance
      let extraMsg = "";
      if (extraForPrevDue > 0 && paymentMethod !== "CREDIT" && orderToDeliver.customer_id) {
        const extraRes = await collectCustomerDueAsStaff({
          customerId: orderToDeliver.customer_id,
          amount: extraForPrevDue,
          paymentMethod: paymentMethod === "UPI" ? "UPI" : "CASH",
          notes: `Extra due collected with order #${orderToDeliver.order_number}`,
        });
        if (extraRes.success && extraRes.data) {
          extraMsg = ` + ${formatCurrency(extraForPrevDue)} toward previous due (New Due: ${formatCurrency(extraRes.data.newBalance)}).`;
        }
      }

      // Optimistic update
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderToDeliver.id
            ? {
                ...o,
                status: "DELIVERED",
                actual_quantity_delivered: deliverQty,
                empty_jars_collected: emptyCollected,
                amount_paid: paymentMethod === "CREDIT" ? o.amount_paid : forOrder,
                payment_status: paymentMethod === "CREDIT" ? "PENDING" : forOrder >= o.total_amount ? "PAID" : "PARTIALLY_PAID",
                delivered_at: new Date().toISOString(),
              }
            : o
        )
      );

      addToast({
        type: "success",
        title: "Delivery Done! / ডেলিভারি সম্পন্ন",
        message: `Order #${orderToDeliver.order_number} delivered.${extraMsg}`,
      });

      setOrderToDeliver(null);
      loadData(selectedDate);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to record delivery.";
      addToast({
        type: "error",
        title: "Delivery Failed",
        message: msg,
      });
    } finally {
      setIsDelivering(false);
    }
  };

  // Handle Log Out
  const handleSignOut = async () => {
    await signOutAndReplaceLogin(router);
  };

  // Metrics calculations for the day
  const metrics = React.useMemo(() => {
    const total = orders.length;
    const delivered = orders.filter((o) => o.status === "DELIVERED");
    const deliveredCount = delivered.length;
    const pendingCount = total - deliveredCount;

    let fullJars = 0;
    let emptyJars = 0;
    let collectedAmount = 0;

    delivered.forEach((o) => {
      fullJars += o.actual_quantity_delivered ?? (o.items?.reduce((s, it) => s + (it.quantity || 0), 0) || 0);
      emptyJars += o.empty_jars_collected ?? 0;
      collectedAmount += Number(o.amount_paid || 0);
    });

    return {
      total,
      deliveredCount,
      pendingCount,
      fullJars,
      emptyJars,
      collectedAmount,
    };
  }, [orders]);

  const pendingOrders = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
  const completedOrders = orders.filter((o) => o.status === "DELIVERED");

  return (
    <div className="min-h-screen bg-muted/20 pb-24">
      {/* Blue Top Header (Matches Admin Topbar) */}
      <header className="sticky top-0 z-40 bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white border-b border-blue-500/40 shadow-md shadow-blue-900/15">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-2xl bg-white/20 border border-white/30 flex items-center justify-center text-white shadow-sm font-black text-sm shrink-0">
              {staffProfile?.full_name ? staffProfile.full_name.charAt(0).toUpperCase() : <Truck className="h-5 w-5" />}
            </div>
            <div className="min-w-0">
              <div className="font-black text-sm sm:text-base text-white leading-snug truncate">
                {staffProfile?.full_name || "Delivery Staff"}
              </div>
              <div className="text-[11px] text-sky-100 flex items-center gap-1.5 flex-wrap">
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/20 text-white font-black uppercase">
                  Fleet Staff
                </span>
                {staffProfile?.phone && <span>• {staffProfile.phone}</span>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <PageHelpButton staffSection={activeSection} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadData(selectedDate)}
              disabled={isLoading}
              className="h-8 px-2.5 text-xs gap-1.5 bg-white/15 hover:bg-white/25 text-white border-white/30 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSignOut}
              className="h-8 px-2.5 text-xs gap-1.5 bg-white/15 hover:bg-rose-500 text-white hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-3.5 sm:p-6 space-y-4">
        {/* Delivery Date Filter Bar — ONLY shown on Deliveries tab! */}
        {activeSection === "deliveries" && (
          <div className="p-3 rounded-2xl bg-card border-2 border-border shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-sky-600 shrink-0" />
                <span className="text-xs font-black text-foreground uppercase tracking-wider">
                  Delivery Date (ডেলিভারি তারিখ)
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSelectedDate(getISTDateString())}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 ${
                    selectedDate === getISTDateString()
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(getISTDateString(new Date(Date.now() - 86400000)))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 ${
                    selectedDate === getISTDateString(new Date(Date.now() - 86400000))
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  Yesterday
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(getISTDateString(new Date(Date.now() + 86400000)))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 ${
                    selectedDate === getISTDateString(new Date(Date.now() + 86400000))
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  Tomorrow
                </button>
                <div className="w-36 shrink-0">
                  <Input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="h-8 text-xs font-bold"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeSection === "deliveries" ? (
          <>
            {/* Daily KPI Metric Cards — FULL SOLID BRIGHT COLORS */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              {/* Deliveries Done */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md shadow-emerald-600/20 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-100">ডেলিভারি সম্পন্ন</span>
                  <CheckCircle2 className="h-4 w-4 text-white/90" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {metrics.deliveredCount} <span className="text-xs font-bold text-emerald-100">/ {metrics.total}</span>
                </div>
                <div className="text-[10px] text-emerald-100 font-bold">
                  {metrics.pendingCount} টি বাকি আছে
                </div>
              </div>

              {/* Jars Delivered */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-md shadow-blue-600/20 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-100">জার দেওয়া হয়েছে</span>
                  <Droplets className="h-4 w-4 text-white/90" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {metrics.fullJars} <span className="text-xs font-bold text-sky-100">jars</span>
                </div>
                <div className="text-[10px] text-sky-100 font-bold">
                  গ্রাহককে ডেলিভারি দেওয়া হয়েছে
                </div>
              </div>

              {/* Jars Collected */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-md shadow-amber-600/20 space-y-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-100">জার সংগ্রহ হয়েছে</span>
                    <RotateCcw className="h-4 w-4 text-white/90" />
                  </div>
                  <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                    {metrics.emptyJars} <span className="text-xs font-bold text-amber-100">jars</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openReturnModal(metrics.emptyJars)}
                  className="mt-1 px-2.5 py-1 rounded-xl text-[10px] font-black bg-white text-amber-700 hover:bg-amber-50 flex items-center justify-center gap-1 shadow-xs cursor-pointer active:scale-95"
                >
                  <Boxes className="h-3 w-3" />
                  <span>স্টকে জমা দিন</span>
                </button>
              </div>

              {/* Total Money Collected */}
              <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md shadow-indigo-600/20 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-indigo-100">মোট টাকা আদায়</span>
                  <DollarSign className="h-4 w-4 text-white/90" />
                </div>
                <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                  {formatCurrency(metrics.collectedAmount)}
                </div>
                <div className="text-[10px] text-indigo-100 font-bold">
                  নগদ ও ইউপিআই আদায়
                </div>
              </div>
            </div>

            {/* 1-Tap Refill 20L Local Jars Bar (Empty -> Filled + Auto-logs Salary Refilling) */}
            {localJarBal && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-sky-600 p-3 text-white shadow-md flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-white/90">
                    20L Local Jar Store (জার রিফিল)
                  </div>
                  <div className="flex items-center gap-3 text-xs sm:text-sm font-black mt-0.5">
                    <span>Empty: {localJarBal.empty}</span>
                    <span className="text-white/60">•</span>
                    <span>Filled: {localJarBal.filled}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRefillModalOpen(true)}
                  className="h-9 px-3.5 rounded-xl bg-white text-orange-700 hover:bg-amber-50 font-black text-xs shadow-sm shrink-0 cursor-pointer active:scale-95 flex items-center gap-1"
                >
                  <Droplets className="h-3.5 w-3.5" />
                  Refill Jars
                </button>
              </div>
            )}

            {/* Quick Work Buttons on First Screen (Jar Delivery | Petty Delivery | Refilling) */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                data-tour="sp-jar-delivery"
                onClick={() => setQuickWorkKind("JAR_DELIVERY")}
                className="rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white p-2.5 shadow-sm active:scale-95 transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5"
              >
                <Truck className="h-4.5 w-4.5" />
                <span className="text-[11px] font-black leading-tight text-center">
                  Jar Delivery
                </span>
                <span className="text-[9px] font-bold text-sky-100">জার ডেলিভারি</span>
              </button>

              <button
                type="button"
                data-tour="sp-petty-delivery"
                onClick={() => setQuickWorkKind("PETTY_DELIVERY")}
                className="rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white p-2.5 shadow-sm active:scale-95 transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5"
              >
                <Package className="h-4.5 w-4.5" />
                <span className="text-[11px] font-black leading-tight text-center">
                  Petty Delivery
                </span>
                <span className="text-[9px] font-bold text-amber-100">পেটি ডেলিভারি</span>
              </button>

              <button
                type="button"
                data-tour="sp-refill-jars"
                onClick={() => setIsRefillModalOpen(true)}
                className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-2.5 shadow-sm active:scale-95 transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5"
              >
                <Droplets className="h-4.5 w-4.5" />
                <span className="text-[11px] font-black leading-tight text-center">
                  Refill Jars
                </span>
                <span className="text-[9px] font-bold text-emerald-100">রিফিলিং</span>
              </button>
            </div>

            {/* Deliveries List */}
            {isLoading ? (
              <div className="p-12 text-center text-xs text-muted-foreground bg-card rounded-2xl border border-border">
                Loading assigned deliveries for {selectedDate}...
              </div>
            ) : orders.length === 0 ? (
              <div className="p-10 text-center rounded-2xl bg-card border border-dashed border-border space-y-2">
                <Truck className="h-8 w-8 text-muted-foreground mx-auto" />
                <h3 className="font-black text-sm text-foreground">No Deliveries Assigned</h3>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  You have no delivery stops assigned on {selectedDate}. Check with the admin or choose another date above.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* 1. Pending Deliveries */}
                {pendingOrders.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-amber-500" />
                        <span>Pending Deliveries (বাকি আছে — {pendingOrders.length})</span>
                      </h3>
                      <span className="text-[11px] text-muted-foreground">Tap button to complete stop</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {pendingOrders.map((order, idx) => {
                        const orderJars = order.items?.reduce((s, it) => s + (it.quantity || 0), 0) || 1;
                        const custInfo = customerMap.get(order.customer_id);
                        const custTotalBal = Number(custInfo?.current_balance || 0);
                        // Since RPC creates unpaid invoice on order creation, subtract this order's bill if already included
                        const prevDue = Math.max(0, Math.round((custTotalBal - (order.payment_status === "PAID" ? 0 : order.total_amount)) * 100) / 100);

                        return (
                          <div
                            key={order.id}
                            className="p-4 rounded-2xl border-2 border-amber-300/80 dark:border-amber-500/40 bg-card hover:border-amber-500 shadow-sm transition-all space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className="text-[10px] font-mono font-bold text-muted-foreground block">
                                  Stop #{idx + 1} • {order.order_number}
                                </span>
                                <h4 className="font-black text-sm text-foreground mt-0.5">
                                  {order.customer_name}
                                </h4>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setKhataCustomerId(order.customer_id)}
                                  className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 text-[10px] font-black cursor-pointer inline-flex items-center gap-1"
                                >
                                  <BookOpen className="h-3 w-3" />
                                  Khata
                                </button>
                                <Badge variant="warning" className="text-[10px] font-black">
                                  Pending
                                </Badge>
                              </div>
                            </div>

                            <div className="space-y-1 text-xs">
                              <div className="flex items-center gap-1.5 text-muted-foreground">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                                <span className="truncate">{order.delivery_address}</span>
                              </div>
                              {order.customer_phone && (
                                <div className="flex items-center gap-1.5">
                                  <Phone className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                                  <a href={`tel:${order.customer_phone}`} className="font-mono text-primary font-bold hover:underline">
                                    {order.customer_phone}
                                  </a>
                                </div>
                              )}
                            </div>

                            {/* Previous Due + This Order 2-Column FULL-COLOR Strip */}
                            <div className="grid grid-cols-2 gap-2 text-center">
                              <div
                                className={`rounded-xl p-2.5 shadow-sm text-white ${
                                  prevDue > 0
                                    ? "bg-gradient-to-br from-rose-500 to-red-600"
                                    : "bg-gradient-to-br from-slate-500 to-slate-600"
                                }`}
                              >
                                <span className="text-[10px] font-black uppercase tracking-wide text-white/90 block">
                                  Previous Due (আগের বাকি)
                                </span>
                                <span className="text-base font-black text-white tabular-nums block mt-0.5">
                                  {formatCurrency(prevDue)}
                                </span>
                              </div>

                              <div className="rounded-xl p-2.5 shadow-sm bg-gradient-to-br from-sky-500 to-blue-600 text-white">
                                <span className="text-[10px] font-black uppercase tracking-wide text-sky-100 block">
                                  This Order ({orderJars})
                                </span>
                                <span className="text-base font-black text-white tabular-nums block mt-0.5">
                                  {formatCurrency(order.total_amount)}
                                </span>
                              </div>
                            </div>

                            {/* Action Button: Mark Delivered */}
                            <Button
                              type="button"
                              onClick={() => openDeliveryModal(order)}
                              className="w-full h-10 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm shadow-md shadow-emerald-500/20 active:scale-95 transition-all cursor-pointer"
                            >
                              🚀 Mark Delivered &amp; Collect
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. Completed Deliveries */}
                {completedOrders.length > 0 && (
                  <div className="space-y-3 pt-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-black uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        <span>Completed Today (সম্পন্ন হয়েছে — {completedOrders.length})</span>
                      </h3>
                      <span className="text-[11px] text-muted-foreground">All items delivered</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {completedOrders.map((order) => {
                        const actualDelivered = order.actual_quantity_delivered ?? order.items?.reduce((s, it) => s + (it.quantity || 0), 0);
                        const emptyReturned = order.empty_jars_collected ?? 0;

                        return (
                          <div
                            key={order.id}
                            className="p-3.5 rounded-2xl border border-border bg-card/60 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className="text-[10px] font-mono text-muted-foreground">
                                  #{order.order_number}
                                </span>
                                <h4 className="font-bold text-sm text-foreground">
                                  {order.customer_name}
                                </h4>
                              </div>
                              <Badge variant="success" className="text-[9px] font-bold shrink-0">
                                ✓ Done
                                {(order.delivered_at || order.updated_at) && (
                                  <span className="ml-1 font-mono">
                                    •{" "}
                                    {formatISTTime(order.delivered_at || order.updated_at)}
                                  </span>
                                )}
                              </Badge>
                            </div>

                            <div className="flex items-center gap-1.5 text-muted-foreground">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              <span className="truncate">{order.delivery_address}</span>
                            </div>

                            <div className="flex items-center justify-between pt-1 border-t border-border/60 text-[11px]">
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                                💧 {actualDelivered} Jars • 🔄 {emptyReturned} Empty
                              </span>
                              <span className="font-black text-foreground">
                                Collected: {formatCurrency(order.amount_paid || 0)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : activeSection === "customers" ? (
          /* ============================================================ */
          /* SECTION: READ-ONLY CUSTOMERS & KHATA (View Only for Staff)   */
          /* ============================================================ */
          <div className="space-y-3">
            <div className="rounded-2xl border border-border bg-card p-2.5 shadow-xs flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search customer, phone, area..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className="pl-9 h-10 text-sm rounded-xl"
                />
              </div>
              {customerSearch && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCustomerSearch("")}
                  className="h-10 px-3 text-xs font-bold rounded-xl"
                >
                  Clear
                </Button>
              )}
            </div>

            {filteredCustomers.length === 0 ? (
              <div className="p-10 text-center rounded-2xl bg-card border border-dashed border-border text-xs text-muted-foreground">
                No matching customers found.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredCustomers.map((c) => {
                  const hasDue = c.current_balance > 0;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-2xl border border-l-4 ${
                        hasDue ? "border-l-rose-500 border-rose-200 dark:border-rose-800/60" : "border-l-emerald-500 border-border"
                      } bg-card p-3.5 shadow-xs space-y-2.5`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-black text-sm text-foreground truncate">
                            {c.business_name || c.contact_name}
                          </h4>
                          {c.phone && (
                            <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline mt-0.5">
                              <Phone className="h-3 w-3" />
                              {c.phone}
                            </a>
                          )}
                          {c.address && (
                            <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                              {c.address}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-center">
                        <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-2">
                          <span className="text-[9px] font-black uppercase text-sky-700 dark:text-sky-300 block">
                            Jars at House
                          </span>
                          <span className="text-sm font-black text-sky-700 dark:text-sky-300 tabular-nums">
                            {c.total_jars_holding}
                          </span>
                        </div>
                        <div className={`rounded-xl border p-2 ${hasDue ? "border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-700/60" : "border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 dark:border-emerald-800/60"}`}>
                          <span className={`text-[9px] font-black uppercase block ${hasDue ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                            Pending Due
                          </span>
                          <span className={`text-sm font-black tabular-nums ${hasDue ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                            {formatCurrency(c.current_balance)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Button
                          size="sm"
                          onClick={() => setKhataCustomerId(c.id)}
                          className="flex-1 h-9 px-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-black gap-1 cursor-pointer"
                        >
                          <BookOpen className="h-3.5 w-3.5 shrink-0" />
                          <span>Khata</span>
                        </Button>
                        {c.total_jars_holding > 0 && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setJarModalCustomer(c);
                              setJarCollectQty(Math.min(1, c.total_jars_holding));
                              setJarCollectNotes("");
                            }}
                            className="h-9 px-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-black gap-1 cursor-pointer"
                          >
                            <Droplets className="h-3.5 w-3.5 shrink-0" />
                            <span>Collect Jar</span>
                          </Button>
                        )}
                        {hasDue && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setDueModalCustomer(c);
                              setDueAmount(String(c.current_balance));
                              setDueMethod("CASH");
                              setDueNotes("");
                            }}
                            className="h-9 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black gap-1 cursor-pointer"
                          >
                            <DollarSign className="h-3.5 w-3.5 shrink-0" />
                            <span>Collect Due</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ============================================================ */
          /* SECTION 3: PIECE-RATE SALARY & KHATA LEDGER (From -> To)     */
          /* ============================================================ */
          <div className="space-y-4">
            {/* 3 Simple Quick Entry Buttons: Jar Delivery | Petty Delivery | Refilling */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                data-tour="sp-jar-delivery"
                onClick={() => setQuickWorkKind("JAR_DELIVERY")}
                className="rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white p-3 shadow-sm active:scale-95 transition-all cursor-pointer flex flex-col items-center justify-center gap-1"
              >
                <Truck className="h-5 w-5" />
                <span className="text-[11px] font-black leading-tight text-center">
                  Jar Delivery
                </span>
                <span className="text-[9px] font-bold text-sky-100">জার ডেলিভারি</span>
              </button>

              <button
                type="button"
                data-tour="sp-petty-delivery"
                onClick={() => setQuickWorkKind("PETTY_DELIVERY")}
                className="rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white p-3 shadow-sm active:scale-95 transition-all cursor-pointer flex flex-col items-center justify-center gap-1"
              >
                <Package className="h-5 w-5" />
                <span className="text-[11px] font-black leading-tight text-center">
                  Petty Delivery
                </span>
                <span className="text-[9px] font-bold text-amber-100">পেটি ডেলিভারি</span>
              </button>

              <button
                type="button"
                data-tour="sp-refill-jars"
                onClick={() => setIsRefillModalOpen(true)}
                className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white p-3 shadow-sm active:scale-95 transition-all cursor-pointer flex flex-col items-center justify-center gap-1"
              >
                <Droplets className="h-5 w-5" />
                <span className="text-[11px] font-black leading-tight text-center">
                  Refilling
                </span>
                <span className="text-[9px] font-bold text-emerald-100">রিফিলিং</span>
              </button>
            </div>

            <StaffSalaryLedgerView refreshKey={workLogRefreshKey} />
          </div>
        )}
      </main>

      {/* FIXED BLUE BOTTOM NAVIGATION BAR (Matches Admin BottomNav) */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 border-t border-white/25 shadow-[0_-8px_30px_rgba(37,99,235,0.28)] safe-area-bottom select-none"
        role="navigation"
        aria-label="Staff Bottom Navigation"
      >
        <div className="flex h-16 items-center justify-around px-2 max-w-md mx-auto">
          {(
            [
              { id: "deliveries" as const, label: "Deliveries", icon: Truck },
              { id: "customers" as const, label: "Customers", icon: Users },
              { id: "salary" as const, label: "Salary", icon: CreditCard },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-tour={`sp-nav-${tab.id}`}
                onClick={() => setActiveSection(tab.id)}
                className={`relative flex flex-1 flex-col items-center justify-center py-1 px-1 min-h-[52px] rounded-2xl transition-all duration-200 touch-manipulation cursor-pointer active:scale-90 ${
                  isActive ? "text-white font-black" : "text-sky-100 hover:text-white"
                }`}
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200 ${
                    isActive
                      ? "bg-white text-blue-700 shadow-lg scale-105"
                      : "hover:bg-white/15 text-sky-100"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span
                  className={`text-[10px] mt-1 tracking-tight ${
                    isActive ? "text-white font-black" : "text-sky-100 font-semibold"
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* TACTILE DELIVERY COMPLETION MODAL */}
      <Dialog
        isOpen={Boolean(orderToDeliver)}
        onClose={() => !isDelivering && setOrderToDeliver(null)}
        className="max-w-md"
      >
        {orderToDeliver && (
          <form onSubmit={handleConfirmDelivery} className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-black text-foreground flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  <span>Confirm Delivery (ডেলিভারি সম্পন্ন)</span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Order #{orderToDeliver.order_number} • {orderToDeliver.customer_name}
                </p>
              </div>
            </div>

            <div className="space-y-3.5">
              {/* Customer & Address Details */}
              <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Customer:</span>
                  <span className="font-bold text-foreground">{orderToDeliver.customer_name}</span>
                </div>
                {orderToDeliver.customer_phone && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Phone:</span>
                    <span className="font-mono text-foreground">{orderToDeliver.customer_phone}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Address:</span>
                  <span className="text-foreground text-right max-w-[200px] truncate">{orderToDeliver.delivery_address}</span>
                </div>
              </div>

              {/* Conditional Jar Steppers */}
              {(() => {
                const hasReusableJars = Boolean(
                  orderToDeliver.items && orderToDeliver.items.some((it) => it.is_reusable_jar)
                );
                const customerHolding = orderToDeliver.customer_jars_holding ?? 0;
                const canCollectJars = hasReusableJars || customerHolding > 0;

                if (!hasReusableJars && !canCollectJars) {
                  return (
                    <div className="p-3 rounded-xl bg-muted/40 border border-border text-center text-xs text-muted-foreground font-semibold">
                      📦 Non-reusable order (প্যাকেজ সামগ্রী) • No jar custody involved
                    </div>
                  );
                }

                return (
                  <div className={`grid gap-3 ${hasReusableJars ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                    {/* Jars Delivered */}
                    {hasReusableJars && (
                      <div className="p-3 rounded-2xl bg-sky-50/50 dark:bg-sky-950/20 border-2 border-sky-200 dark:border-sky-800/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                            <span>💧 Jars Delivered *</span>
                          </label>
                          <span className="text-[10px] text-sky-700 dark:text-sky-300 font-bold">জার দিয়েছেন</span>
                        </div>

                        <div className="flex items-center justify-between bg-card dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() => setDeliverQty(Math.max(0, deliverQty - 1))}
                            className="h-9 w-9 rounded-lg bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer"
                          >
                            -
                          </button>
                          <div className="text-center font-black text-base text-foreground">
                            {deliverQty} <span className="text-[10px] font-normal text-muted-foreground">jars</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeliverQty(deliverQty + 1)}
                            className="h-9 w-9 rounded-lg bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer shadow-xs"
                          >
                            +
                          </button>
                        </div>

                        <div className="flex items-center gap-1 flex-wrap pt-0.5">
                          {[1, 2, 5, 10, 15, 20].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setDeliverQty(preset)}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                                deliverQty === preset ? "bg-sky-500 text-white border-sky-400" : "bg-card text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Jars Collected */}
                    {canCollectJars && (
                      <div className="p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border-2 border-emerald-200 dark:border-emerald-800/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                            <span>🔄 Jars Collected</span>
                          </label>
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">জার ফেরত</span>
                        </div>

                        <div className="flex items-center justify-between bg-card dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() => setEmptyCollected(Math.max(0, emptyCollected - 1))}
                            className="h-9 w-9 rounded-lg bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer"
                          >
                            -
                          </button>
                          <div className="text-center font-black text-base text-foreground">
                            {emptyCollected} <span className="text-[10px] font-normal text-muted-foreground">{customerHolding > 0 ? `held: ${customerHolding}` : "jars"}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEmptyCollected(emptyCollected + 1)}
                            className="h-9 w-9 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer shadow-xs"
                          >
                            +
                          </button>
                        </div>

                        <div className="flex items-center gap-1 flex-wrap pt-0.5">
                          {[0, 1, 2, 5, 10].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setEmptyCollected(preset)}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                                emptyCollected === preset ? "bg-emerald-500 text-white border-emerald-400" : "bg-card text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                          {hasReusableJars && (
                            <button
                              type="button"
                              onClick={() => setEmptyCollected(deliverQty)}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30 hover:bg-sky-500/20 cursor-pointer"
                            >
                              = Same ({deliverQty})
                            </button>
                          )}
                          {customerHolding > 0 && customerHolding !== deliverQty && (
                            <button
                              type="button"
                              onClick={() => setEmptyCollected(customerHolding)}
                              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/20 cursor-pointer"
                            >
                              All ({customerHolding})
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Payment Mode & Amount Collected */}
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <DollarSign className="h-4 w-4 text-emerald-500" />
                  <span>Payment Collection (টাকা আদায়)</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["CASH", "UPI", "CREDIT"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(m);
                        if (m === "CASH" || m === "UPI") {
                          setAmountCollected(orderToDeliver.total_amount);
                        } else {
                          setAmountCollected(0);
                        }
                      }}
                      className={`p-2.5 rounded-xl text-xs font-black border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer active:scale-95 ${
                        paymentMethod === m
                          ? m === "CASH"
                            ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-400 shadow-sm"
                            : m === "UPI"
                            ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white border-sky-400 shadow-sm"
                            : "bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400 shadow-sm"
                          : "bg-card text-foreground border-border hover:bg-muted"
                      }`}
                    >
                      <span className="text-base">{m === "CASH" ? "💵" : m === "UPI" ? "📱" : "⏳"}</span>
                      <span>{m === "CASH" ? "Cash (নগদ)" : m === "UPI" ? "Online UPI" : "Credit (বাকি)"}</span>
                    </button>
                  ))}
                </div>

                {paymentMethod !== "CREDIT" && (() => {
                  const custInfo = customerMap.get(orderToDeliver.customer_id);
                  const custTotalBal = Number(custInfo?.current_balance || 0);
                  const prevDue = Math.max(0, Math.round((custTotalBal - (orderToDeliver.payment_status === "PAID" ? 0 : orderToDeliver.total_amount)) * 100) / 100);
                  const totalDueNow = Math.round((prevDue + orderToDeliver.total_amount) * 100) / 100;
                  const newDueAfterPay = Math.max(0, Math.round((totalDueNow - (Number(amountCollected) || 0)) * 100) / 100);

                  return (
                    <div className="space-y-2 pt-1">
                      {prevDue > 0 && (
                        <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs space-y-1">
                          <div className="flex justify-between font-bold text-rose-800 dark:text-rose-200">
                            <span>Previous Due (আগের বাকি):</span>
                            <span>{formatCurrency(prevDue)}</span>
                          </div>
                          <div className="flex justify-between font-bold text-sky-800 dark:text-sky-200">
                            <span>Today&apos;s Bill:</span>
                            <span>{formatCurrency(orderToDeliver.total_amount)}</span>
                          </div>
                          <div className="flex justify-between font-black text-foreground pt-1 border-t border-rose-200 dark:border-rose-800">
                            <span>Total Payable:</span>
                            <span>{formatCurrency(totalDueNow)}</span>
                          </div>
                        </div>
                      )}

                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-xs font-bold text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={amountCollected}
                          onChange={(e) => setAmountCollected(parseFloat(e.target.value) || 0)}
                          placeholder={`Amount collected`}
                          className="text-sm font-black pl-7 h-10"
                        />
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setAmountCollected(orderToDeliver.total_amount)}
                          className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300 border border-sky-200 dark:border-sky-800 cursor-pointer"
                        >
                          Bill {formatCurrency(orderToDeliver.total_amount)}
                        </button>
                        {prevDue > 0 && (
                          <button
                            type="button"
                            onClick={() => setAmountCollected(totalDueNow)}
                            className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 cursor-pointer"
                          >
                            All Due {formatCurrency(totalDueNow)}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setAmountCollected(0)}
                          className="px-2.5 py-1 rounded-xl text-[11px] font-black bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800 cursor-pointer"
                        >
                          ₹0 (Due)
                        </button>
                      </div>

                      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Remaining Due After Payment:{" "}
                        <span className={newDueAfterPay > 0 ? "text-rose-600 dark:text-rose-400 font-black" : "text-emerald-600 dark:text-emerald-400 font-black"}>
                          {formatCurrency(newDueAfterPay)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Delivery Notes */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Notes (ঐচ্ছিক মন্তব্য)</label>
                <Input
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="e.g. Delivered to reception, empty jar seal checked"
                  className="text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOrderToDeliver(null)}
                disabled={isDelivering}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isDelivering}
                className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold"
              >
                {isDelivering ? "Recording..." : "Confirm Delivery (ডেলিভারি কনফার্ম)"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      {/* RETURN JARS TO GODOWN STOCK MODAL */}
      <Dialog
        isOpen={isReturnModalOpen}
        onClose={() => !isSubmittingReturn && setIsReturnModalOpen(false)}
        className="max-w-md"
      >
        <form onSubmit={handleConfirmReturn} className="p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Boxes className="h-5 w-5 text-amber-500" />
                Return Jars to Godown Stock (স্টকে জমা)
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Staff: <span className="font-bold text-foreground">{staffProfile?.full_name}</span>
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border-2 border-amber-200 dark:border-amber-800/60 space-y-2">
              <label className="text-xs font-black text-foreground flex items-center justify-between">
                <span>Number of Jars Returning to Godown *</span>
                <span className="text-[10px] text-amber-700 dark:text-amber-300 font-bold">কতগুলি জার জমা দেবেন</span>
              </label>

              <div className="flex items-center justify-between bg-card dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-1 shadow-xs">
                <button
                  type="button"
                  onClick={() => setReturnQty(Math.max(1, returnQty - 1))}
                  className="h-9 w-9 rounded-lg bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer"
                >
                  -
                </button>
                <div className="text-center font-black text-base text-foreground">
                  {returnQty} <span className="text-[10px] font-normal text-muted-foreground">jars</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReturnQty(returnQty + 1)}
                  className="h-9 w-9 rounded-lg bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer shadow-xs"
                >
                  +
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {[1, 5, 10, 20, 30, 50].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReturnQty(preset)}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                      returnQty === preset
                        ? "bg-amber-500 text-white border-amber-400"
                        : "bg-card text-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Notes / Remark (মন্তব্য)
              </label>
              <Input
                value={returnNotes}
                onChange={(e) => setReturnNotes(e.target.value)}
                placeholder="e.g. Unloaded into godown washing bay"
                className="text-xs"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsReturnModalOpen(false)}
              disabled={isSubmittingReturn}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmittingReturn}
              className="bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold"
            >
              {isSubmittingReturn ? "Saving..." : "Confirm Stock Return (স্টকে জমা দিন)"}
            </Button>
          </div>
        </form>
      </Dialog>
      {/* READ-ONLY CUSTOMER KHATA MODAL (View Only for Staff) */}
      <StaffCustomerKhataModal
        customerId={khataCustomerId}
        onClose={() => setKhataCustomerId(null)}
      />

      {/* COLLECT JAR FROM CUSTOMER MODAL */}
      <Dialog
        isOpen={Boolean(jarModalCustomer)}
        onClose={() => !isCollectingJar && setJarModalCustomer(null)}
        title={jarModalCustomer ? `Collect Jar — ${jarModalCustomer.business_name || jarModalCustomer.contact_name}` : "Collect Jar"}
        description="Deducts from customer custody & adds back to store stock"
      >
        {jarModalCustomer && (
          <form onSubmit={handleConfirmJarCollection} className="space-y-3">
            <div className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white p-3 flex justify-between text-xs font-black">
              <span>Jars at Customer House:</span>
              <span>{jarModalCustomer.total_jars_holding} Jars</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setJarCollectQty((q) => Math.max(1, q - 1))}
                className="h-11 w-11 rounded-xl bg-muted font-black text-lg cursor-pointer"
              >
                −
              </button>
              <Input
                type="number"
                min={1}
                max={jarModalCustomer.total_jars_holding}
                value={jarCollectQty}
                onChange={(e) =>
                  setJarCollectQty(
                    Math.min(jarModalCustomer.total_jars_holding, Math.max(1, parseInt(e.target.value, 10) || 1))
                  )
                }
                className="h-11 text-center text-lg font-black flex-1"
              />
              <button
                type="button"
                onClick={() => setJarCollectQty((q) => Math.min(jarModalCustomer.total_jars_holding, q + 1))}
                className="h-11 w-11 rounded-xl bg-amber-500 text-white font-black text-lg cursor-pointer"
              >
                +
              </button>
            </div>

            <div className="flex gap-1.5 flex-wrap">
              {[1, 2, 3, 5]
                .filter((n) => n <= jarModalCustomer.total_jars_holding)
                .map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setJarCollectQty(n)}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                      jarCollectQty === n
                        ? "bg-amber-500 text-white border-amber-500"
                        : "bg-muted text-foreground border-border"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setJarCollectQty(jarModalCustomer.total_jars_holding)}
                className="flex-1 py-1.5 rounded-xl text-xs font-black bg-amber-100 text-amber-800 border border-amber-300 cursor-pointer"
              >
                All ({jarModalCustomer.total_jars_holding})
              </button>
            </div>

            <Input
              label="Notes (Optional)"
              value={jarCollectNotes}
              onChange={(e) => setJarCollectNotes(e.target.value)}
              placeholder="e.g. Empty jars collected from home"
            />

            <Button
              type="submit"
              disabled={isCollectingJar}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black cursor-pointer"
            >
              {isCollectingJar ? "Saving..." : `Confirm Collect (${jarCollectQty} Jars)`}
            </Button>
          </form>
        )}
      </Dialog>

      {/* REFILL 20L LOCAL JARS MODAL (Empty -> Filled + Auto-Logs Salary Refill Count) */}
      <RefillJarsModal
        isOpen={isRefillModalOpen}
        onClose={() => setIsRefillModalOpen(false)}
        productId={localJarBal?.productId}
        productName={localJarBal?.productName}
        filledCount={localJarBal?.filled ?? 0}
        emptyCount={localJarBal?.empty ?? 0}
        defaultLogToWorkLog={true}
        onSuccess={async () => {
          setWorkLogRefreshKey((k) => k + 1);
          await loadData(selectedDate);
        }}
      />

      {/* QUICK NUMBER-ONLY POPUP: Jar Delivery or Petty Delivery */}
      <QuickWorkCountModal
        isOpen={Boolean(quickWorkKind)}
        onClose={() => setQuickWorkKind(null)}
        kind={quickWorkKind || "JAR_DELIVERY"}
        onSuccess={() => setWorkLogRefreshKey((k) => k + 1)}
      />

      {/* STANDALONE DUE COLLECTION MODAL */}
      <Dialog
        isOpen={Boolean(dueModalCustomer)}
        onClose={() => !isCollectingDue && setDueModalCustomer(null)}
        title={dueModalCustomer ? `Collect Due — ${dueModalCustomer.business_name || dueModalCustomer.contact_name}` : "Collect Due"}
        description="Reduces customer pending balance immediately"
      >
        {dueModalCustomer && (
          <form onSubmit={handleConfirmDueCollection} className="space-y-3">
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 p-3 flex justify-between text-xs font-black text-rose-800 dark:text-rose-200">
              <span>Current Pending Due:</span>
              <span>{formatCurrency(dueModalCustomer.current_balance)}</span>
            </div>
            <Input
              label="Amount Collected (₹)"
              type="number"
              step="0.01"
              min="1"
              value={dueAmount}
              onChange={(e) => setDueAmount(e.target.value)}
              required
            />
            <div className="grid grid-cols-2 gap-2">
              {(["CASH", "UPI"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDueMethod(m)}
                  className={`py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                    dueMethod === m
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-card text-foreground border-border"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <Input
              label="Notes (Optional)"
              value={dueNotes}
              onChange={(e) => setDueNotes(e.target.value)}
              placeholder="e.g. Old due payment received"
            />
            <Button
              type="submit"
              disabled={isCollectingDue}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer"
            >
              {isCollectingDue ? "Saving..." : "Confirm Collection"}
            </Button>
          </form>
        )}
      </Dialog>
    </div>
  );
}

