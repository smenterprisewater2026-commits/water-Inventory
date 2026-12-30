"use client";

import * as React from "react";
import Link from "next/link";
import {
  Building2,
  Plus,
  Search,
  Phone,
  MapPin,
  RotateCcw,
  History,
  RefreshCw,
  Pencil,
  Trash2,
  Droplets,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import {
  getSuppliers,
  createSupplier,
  updateSupplier,
  deleteSupplier,
} from "@/modules/suppliers/supplier.service";
import {
  SupplierRecord,
  SupplierInput,
  UpdateSupplierInput,
} from "@/modules/suppliers/supplier.schema";
import {
  getPurchases,
  getSupplierPayments,
  recordSupplierPayment,
} from "@/modules/purchases/purchase.service";
import { Wallet } from "lucide-react";
import { PurchaseRecord, SupplierPaymentRecord } from "@/modules/purchases/purchase.schema";
import {
  getSupplierJarFillUps,
  updateSupplierJarFillUp,
  revertSupplierJarFillUp,
  SupplierJarFillUpEntry,
} from "@/modules/jars/jar.service";
import { formatCurrency } from "@/lib/utils";
import { formatISTDateTime } from "@/lib/ist";

const SUPPLIERS_STORAGE_KEY = "aquatrack_suppliers_cache_v2";

let cachedSuppliersState: {
  items: SupplierRecord[];
  timestamp: number;
} | null = null;

function getInitialSuppliers(): SupplierRecord[] {
  if (cachedSuppliersState && cachedSuppliersState.items.length > 0) {
    return cachedSuppliersState.items;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(SUPPLIERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.items)) {
          cachedSuppliersState = parsed;
          return parsed.items;
        }
      }
    } catch {
      // Ignore cache error
    }
  }
  return [];
}

export default function SuppliersPage() {
  const { addToast } = useToast();
  const initialData = React.useMemo(() => getInitialSuppliers(), []);
  const [suppliers, setSuppliers] = React.useState<SupplierRecord[]>(initialData);
  const [allPurchases, setAllPurchases] = React.useState<PurchaseRecord[]>([]);
  const [allPayments, setAllPayments] = React.useState<SupplierPaymentRecord[]>([]);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(initialData.length === 0);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // Add Supplier Modal
  const [isAddModalOpen, setIsAddModalOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  useSubmitLoadingSync(isSubmitting, "Saving Supplier...", "সাপ্লায়ার তথ্য সংরক্ষণ হচ্ছে...");
  const [name, setName] = React.useState("");
  const [contactPerson, setContactPerson] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [gstin, setGstin] = React.useState("");
  const [paymentTermsDays, setPaymentTermsDays] = React.useState("15");
  const [addErrors, setAddErrors] = React.useState<{
    name?: string;
    contactPerson?: string;
    phone?: string;
  }>({});

  // Edit Supplier Modal
  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [editingSupplier, setEditingSupplier] = React.useState<SupplierRecord | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editContactPerson, setEditContactPerson] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [editAddress, setEditAddress] = React.useState("");
  const [editGstin, setEditGstin] = React.useState("");
  const [editPaymentTermsDays, setEditPaymentTermsDays] = React.useState("15");
  const [editIsActive, setEditIsActive] = React.useState(true);
  const [editErrors, setEditErrors] = React.useState<{
    name?: string;
    contactPerson?: string;
    phone?: string;
  }>({});

  // Supplier History Modal
  const [selectedSupplierForHistory, setSelectedSupplierForHistory] =
    React.useState<SupplierRecord | null>(null);
  const [historyPurchases, setHistoryPurchases] = React.useState<PurchaseRecord[]>([]);
  const [historyPayments, setHistoryPayments] = React.useState<SupplierPaymentRecord[]>([]);
  const [historyFillUps, setHistoryFillUps] = React.useState<SupplierJarFillUpEntry[]>([]);
  const [fillUpsBySupplier, setFillUpsBySupplier] = React.useState<Record<string, number>>({});
  const [isLoadingHistory, setIsLoadingHistory] = React.useState(false);

  // Edit Jar Fill-up Modal
  const [editingFillUp, setEditingFillUp] = React.useState<SupplierJarFillUpEntry | null>(null);
  const [editFillSupplierId, setEditFillSupplierId] = React.useState("");
  const [editFillQty, setEditFillQty] = React.useState("1");
  const [editFillNotes, setEditFillNotes] = React.useState("");
  const [isSavingFillUp, setIsSavingFillUp] = React.useState(false);

  // Revert / Delete mistaken Jar Fill-up Modal
  const [revertingFillUp, setRevertingFillUp] = React.useState<SupplierJarFillUpEntry | null>(null);
  const [revertReason, setRevertReason] = React.useState("");
  const [isRevertingFillUp, setIsRevertingFillUp] = React.useState(false);

  useSubmitLoadingSync(isSavingFillUp, "Updating Jar Fill-up...", "জার রিফিল আপডেট হচ্ছে...");
  useSubmitLoadingSync(isRevertingFillUp, "Reverting Jar Fill-up...", "ভুল রিফিল বাতিল হচ্ছে...");

  const handleConfirmRevertFillUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revertingFillUp) return;
    setIsRevertingFillUp(true);
    try {
      const res = await revertSupplierJarFillUp({
        movementId: revertingFillUp.id,
        reason: revertReason.trim() || undefined,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Revert Failed", message: res.error || "Could not revert jar fill-up." });
        return;
      }
      addToast({
        type: "success",
        title: "Jar Fill-up Reverted",
        message: `Removed ${res.data.revertedQty} jar fill-up, moved back to Empty stock, updated work log, and saved to Audit Trail.`,
      });
      setRevertingFillUp(null);
      setRevertReason("");
      await loadData(true);
      if (selectedSupplierForHistory) {
        await handleOpenHistory(selectedSupplierForHistory);
      }
    } finally {
      setIsRevertingFillUp(false);
    }
  };

  const handleConfirmEditFillUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFillUp) return;
    const qty = Math.round(Number(editFillQty) || 0);
    if (qty <= 0) {
      addToast({ type: "error", title: "Invalid Quantity", message: "Quantity must be at least 1." });
      return;
    }
    setIsSavingFillUp(true);
    try {
      const res = await updateSupplierJarFillUp({
        movementId: editingFillUp.id,
        supplierId: editFillSupplierId,
        quantity: qty,
        notes: editFillNotes.trim() || undefined,
      });
      if (!res.success) {
        addToast({ type: "error", title: "Update Failed", message: res.error || "Could not update jar fill-up." });
        return;
      }
      addToast({
        type: "success",
        title: "Jar Fill-up Updated",
        message: "Updated quantity/vendor and saved to Audit Trail.",
      });
      setEditingFillUp(null);
      await loadData(true);
      if (selectedSupplierForHistory) {
        await handleOpenHistory(selectedSupplierForHistory);
      }
    } finally {
      setIsSavingFillUp(false);
    }
  };

  // Pay Supplier Modal
  const [paySupplier, setPaySupplier] = React.useState<SupplierRecord | null>(null);
  const [payPurchase, setPayPurchase] = React.useState<PurchaseRecord | null>(null);
  const [payAmount, setPayAmount] = React.useState("");
  const [payMethod, setPayMethod] = React.useState<"CASH" | "UPI" | "BANK_TRANSFER">("CASH");
  const [payRef, setPayRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");
  const [isPayingSupplier, setIsPayingSupplier] = React.useState(false);

  // Delete Supplier Confirmation Modal
  const [supplierToDelete, setSupplierToDelete] = React.useState<SupplierRecord | null>(null);
  const [isDeletingSupplier, setIsDeletingSupplier] = React.useState(false);

  useSubmitLoadingSync(isPayingSupplier, "Recording Supplier Payment...", "সাপ্লায়ার পেমেন্ট সংরক্ষণ হচ্ছে...");
  useSubmitLoadingSync(isDeletingSupplier, "Deleting Supplier...", "সাপ্লায়ার মুছে ফেলা হচ্ছে...");

  const handleConfirmDeleteSupplier = async () => {
    if (!supplierToDelete) return;
    setIsDeletingSupplier(true);
    try {
      const res = await deleteSupplier(supplierToDelete.id);
      if (!res.success) {
        addToast({
          type: "error",
          title: "Cannot Delete Supplier",
          message: res.error || "Failed to delete supplier.",
        });
        return;
      }
      addToast({
        type: "success",
        title: "Supplier Deleted",
        message: `"${supplierToDelete.name}" has been removed.`,
      });
      setSupplierToDelete(null);
      await loadData(true);
    } finally {
      setIsDeletingSupplier(false);
    }
  };

  const openPaySupplierModal = (s: SupplierRecord, po?: PurchaseRecord, overrideDue?: number) => {
    setPaySupplier(s);
    setPayPurchase(po || null);
    const defaultAmt = po ? po.balance_due : overrideDue !== undefined ? overrideDue : s.current_payable || 0;
    setPayAmount(defaultAmt > 0 ? String(defaultAmt) : "");
    setPayMethod("CASH");
    setPayRef("");
    setPayNotes(po ? `Payment for ${po.po_number}` : `Due settlement for ${s.name}`);
  };

  const handleConfirmPaySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paySupplier) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) {
      addToast({ type: "error", title: "Invalid Amount", message: "Please enter a payment amount greater than zero." });
      return;
    }
    setIsPayingSupplier(true);
    try {
      const res = await recordSupplierPayment({
        supplier_id: paySupplier.id,
        purchase_id: payPurchase?.id,
        amount: amt,
        payment_method: payMethod,
        payment_date: new Date().toISOString().split("T")[0],
        reference_number: payRef.trim() || undefined,
        notes: payNotes.trim() || undefined,
      });
      if (!res.success) {
        addToast({ type: "error", title: "Payment Failed", message: res.error || "Could not record payment." });
        return;
      }
      addToast({
        type: "success",
        title: "Supplier Payment Recorded",
        message: `Paid ${formatCurrency(amt)} to ${paySupplier.name}. Payable due updated everywhere!`,
      });
      const historyTarget = selectedSupplierForHistory;
      setPaySupplier(null);
      setPayPurchase(null);
      await loadData(true);
      if (historyTarget) {
        void handleOpenHistory(historyTarget);
      }
    } finally {
      setIsPayingSupplier(false);
    }
  };

  const loadData = React.useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    else if (!cachedSuppliersState || cachedSuppliersState.items.length === 0) setIsLoading(true);
    setLoadError(null);

    try {
      const [res, purRes, payRes, fillRes] = await Promise.all([
        getSuppliers({ pageSize: 100 }),
        getPurchases(),
        getSupplierPayments(),
        getSupplierJarFillUps(),
      ]);
      if (!res.success) {
        throw new Error(res.error || "Failed to retrieve suppliers.");
      }
      const items = res.data?.items || [];
      setSuppliers(items);
      if (purRes.success && purRes.data) setAllPurchases(purRes.data);
      if (payRes.success && payRes.data) setAllPayments(payRes.data);
      if (fillRes.success && fillRes.data) setFillUpsBySupplier(fillRes.data.totalBySupplier);
      const freshCache = { items, timestamp: Date.now() };
      cachedSuppliersState = freshCache;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(SUPPLIERS_STORAGE_KEY, JSON.stringify(freshCache));
        } catch {
          // Ignore
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load suppliers.";
      if (!cachedSuppliersState || cachedSuppliersState.items.length === 0) {
        setLoadError(msg);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();

    const errs: { name?: string; contactPerson?: string; phone?: string } = {};
    if (!name.trim() || name.trim().length < 2) {
      errs.name = "Supplier / Plant name must be at least 2 characters.";
    }
    if (!contactPerson.trim() || contactPerson.trim().length < 2) {
      errs.contactPerson = "Contact person name must be at least 2 characters.";
    }
    if (phone.trim().length < 6) {
      errs.phone = "Phone number must be at least 6 digits.";
    }
    if (Object.keys(errs).length > 0) {
      setAddErrors(errs);
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errs)[0],
      });
      return;
    }
    setAddErrors({});

    setIsSubmitting(true);

    try {
      const input: SupplierInput = {
        name: name.trim(),
        contact_person: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        address: address.trim() || null,
        gstin: gstin.trim() || null,
        payment_terms_days: Number(paymentTermsDays) || 15,
      };

      const res = await createSupplier(input);

      if (!res.success || !res.data) {
        throw new Error(res.error || "Failed to create supplier.");
      }

      addToast({
        type: "success",
        title: "Supplier Registered",
        message: `${res.data.name} added to suppliers directory.`,
      });

      // Reset and close
      setName("");
      setContactPerson("");
      setPhone("");
      setEmail("");
      setAddress("");
      setGstin("");
      setPaymentTermsDays("15");
      setIsAddModalOpen(false);

      void loadData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create supplier.";
      addToast({
        type: "error",
        title: "Registration Failed",
        message: msg,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenEdit = (s: SupplierRecord) => {
    setEditingSupplier(s);
    setEditName(s.name);
    setEditContactPerson(s.contact_person);
    setEditPhone(s.phone);
    setEditEmail(s.email || "");
    setEditAddress(s.address || "");
    setEditGstin(s.gstin || "");
    setEditPaymentTermsDays(String(s.payment_terms_days));
    setEditIsActive(s.is_active);
    setEditErrors({});
    setIsEditModalOpen(true);
  };

  const handleUpdateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSupplier) return;

    const errs: { name?: string; contactPerson?: string; phone?: string } = {};
    if (!editName.trim() || editName.trim().length < 2) {
      errs.name = "Supplier name must be at least 2 characters.";
    }
    if (!editContactPerson.trim() || editContactPerson.trim().length < 2) {
      errs.contactPerson = "Contact person must be at least 2 characters.";
    }
    if (editPhone.trim().length < 6) {
      errs.phone = "Phone number must be at least 6 digits.";
    }
    if (Object.keys(errs).length > 0) {
      setEditErrors(errs);
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errs)[0],
      });
      return;
    }
    setEditErrors({});

    setIsSubmitting(true);

    try {
      const input: UpdateSupplierInput = {
        id: editingSupplier.id,
        name: editName.trim(),
        contact_person: editContactPerson.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim() || null,
        address: editAddress.trim() || null,
        gstin: editGstin.trim() || null,
        payment_terms_days: Number(editPaymentTermsDays) || 15,
        is_active: editIsActive,
      };

      const res = await updateSupplier(input);

      if (!res.success) {
        throw new Error(res.error || "Failed to update supplier.");
      }

      addToast({
        type: "success",
        title: "Supplier Updated",
        message: `${editName} profile updated successfully.`,
      });

      setIsEditModalOpen(false);
      await loadData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update supplier.";
      addToast({
        type: "error",
        title: "Update Failed",
        message: msg,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenHistory = async (s: SupplierRecord) => {
    setSelectedSupplierForHistory(s);
    setIsLoadingHistory(true);
    try {
      const [purchasesRes, paymentsRes, fillUpsRes] = await Promise.all([
        getPurchases({ supplierId: s.id }),
        getSupplierPayments({ supplierId: s.id }),
        getSupplierJarFillUps(s.id),
      ]);

      if (purchasesRes.success && purchasesRes.data) {
        setHistoryPurchases(purchasesRes.data);
      } else {
        setHistoryPurchases([]);
      }

      if (paymentsRes.success && paymentsRes.data) {
        setHistoryPayments(paymentsRes.data);
      } else {
        setHistoryPayments([]);
      }

      if (fillUpsRes.success && fillUpsRes.data) {
        setHistoryFillUps(fillUpsRes.data.entries);
      } else {
        setHistoryFillUps([]);
      }
    } catch {
      setHistoryPurchases([]);
      setHistoryPayments([]);
      setHistoryFillUps([]);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const [currentPage, setCurrentPage] = React.useState(1);
  const PAGE_SIZE = 12;

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const filtered = suppliers.filter((s) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.contact_person.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      (s.address && s.address.toLowerCase().includes(q)) ||
      (s.gstin && s.gstin.toLowerCase().includes(q))
    );
  });

  const supplierStatsMap = React.useMemo(() => {
    const map: Record<string, { bought: number; paid: number; poDue: number; poCount: number; unpaidCount: number; lastPoDate: string | null }> = {};
    for (const p of allPurchases) {
      if (p.status === "CANCELLED") continue;
      const cur = map[p.supplier_id] || { bought: 0, paid: 0, poDue: 0, poCount: 0, unpaidCount: 0, lastPoDate: null };
      cur.bought += Number(p.total_amount || 0);
      cur.poDue += Math.max(0, Number(p.balance_due || 0));
      cur.poCount += 1;
      if (Number(p.balance_due || 0) > 0) cur.unpaidCount += 1;
      if (!cur.lastPoDate || p.purchase_date > cur.lastPoDate) cur.lastPoDate = p.purchase_date;
      map[p.supplier_id] = cur;
    }
    for (const pay of allPayments) {
      const cur = map[pay.supplier_id] || { bought: 0, paid: 0, poDue: 0, poCount: 0, unpaidCount: 0, lastPoDate: null };
      cur.paid += Number(pay.amount || 0);
      map[pay.supplier_id] = cur;
    }
    return map;
  }, [allPurchases, allPayments]);

  const totalPayables = suppliers.reduce((sum, s) => {
    const st = supplierStatsMap[s.id];
    const effectiveDue = Math.max(Number(s.current_payable || 0), st?.poDue || 0);
    return sum + effectiveDue;
  }, 0);
  const totalPlantJars = suppliers.reduce((sum, s) => sum + (s.jars_in_custody || 0), 0);

  if (isLoading && suppliers.length === 0) {
    return <LoadingState fullPage message="Loading Suppliers & Procurement..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4 max-w-7xl mx-auto pb-16">
      {/* 1. UNIFORM ORDERS-MATCHED SKY→BLUE→INDIGO HEADER */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 p-3.5 sm:p-5 text-white shadow-md">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold text-white mb-1.5">
              <Building2 className="h-3.5 w-3.5 text-sky-100" />
              <span>সাপ্লায়ার ও প্ল্যান্ট ডিরেক্টরি</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Suppliers & Procurement
            </h1>
            <p className="text-[11px] sm:text-xs text-sky-100 font-medium mt-0.5 max-w-2xl">
              Manage wholesale water suppliers, bottling plants, jar accounts, and payables.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => loadData(true)}
              disabled={isRefreshing}
              className="h-9 bg-white/15 hover:bg-white/25 text-white border-white/30 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1 ${isRefreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>

            <Link href="/purchases?new=true">
              <Button
                size="sm"
                className="h-9 bg-white text-blue-700 hover:bg-sky-50 font-black text-xs shadow-sm cursor-pointer active:scale-95 transition-all"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                New PO
              </Button>
            </Link>

            <Button
              size="sm"
              onClick={() => setIsAddModalOpen(true)}
              className="h-9 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-xs shadow-sm cursor-pointer active:scale-95 transition-all"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              + Add Supplier
            </Button>
          </div>
        </div>
      </div>

      {/* 2. ORDERS-MATCHED COMPACT 3-COLUMN MINI-KPI STRIP */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Suppliers
          </span>
          <div className="text-base sm:text-xl font-black text-sky-600 dark:text-sky-400 leading-tight mt-0.5">
            {suppliers.length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Plant Jars
          </span>
          <div className="text-base sm:text-xl font-black text-amber-500 leading-tight mt-0.5">
            {totalPlantJars}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Payables
          </span>
          <div className={`text-xs sm:text-xl font-black leading-tight mt-0.5 truncate ${totalPayables > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {formatCurrency(totalPayables)}
          </div>
        </div>
      </div>

      {/* 3. COMPACT SEARCH & DIRECTORY HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
          <span>Supplier Directory</span>
          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
            {filtered.length}
          </span>
        </h2>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-600 pointer-events-none" />
          <Input
            placeholder="Search supplier, contact, phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-10 text-xs rounded-xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
          />
        </div>
      </div>

      {/* 4. ORDERS-MATCHED SUPPLIER CARDS */}
      {isLoading && suppliers.length === 0 ? (
        <LoadingState message="Loading suppliers directory..." />
      ) : loadError && suppliers.length === 0 ? (
        <ErrorState message={loadError} onRetry={() => loadData(true)} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No Suppliers Found"
          description={
            searchQuery
              ? "No vendors matched your search query."
              : "No procurement suppliers registered yet. Click 'Add Supplier' to register vendors."
          }
          actionLabel={searchQuery ? "Clear Search" : "Add Supplier"}
          onAction={() => {
            if (searchQuery) setSearchQuery("");
            else setIsAddModalOpen(true);
          }}
        />
      ) : (
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((s) => {
            const st = supplierStatsMap[s.id] || { bought: 0, paid: 0, poDue: 0, poCount: 0, unpaidCount: 0, lastPoDate: null };
            const effectiveDue = Math.max(Number(s.current_payable || 0), st.poDue);
            const hasDue = effectiveDue > 0;
            return (
            <div
              key={s.id}
              className={`rounded-2xl border p-3.5 transition-all shadow-xs flex flex-col justify-between gap-2.5 ${
                !s.is_active
                  ? "border-slate-300 dark:border-slate-700 bg-gradient-to-b from-white to-slate-100/80 dark:from-card dark:to-slate-900 opacity-80"
                  : hasDue
                  ? "border-rose-300/90 dark:border-rose-700/60 bg-gradient-to-b from-white to-rose-50/75 dark:from-card dark:to-rose-950/25"
                  : "border-emerald-300/90 dark:border-emerald-700/60 bg-gradient-to-b from-white to-emerald-50/70 dark:from-card dark:to-emerald-950/25"
              }`}
            >
              <div className="space-y-2">
                {/* Row 1: Status Pill + Net Days | Right-aligned Amount */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide text-white ${
                        !s.is_active
                          ? "bg-slate-500"
                          : hasDue
                          ? "bg-gradient-to-r from-rose-500 to-red-500"
                          : "bg-gradient-to-r from-emerald-500 to-teal-500"
                      }`}
                    >
                      {!s.is_active ? "INACTIVE" : hasDue ? "DUE" : "PAID UP"}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Net {s.payment_terms_days}d
                    </span>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-black leading-none ${
                        hasDue
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {hasDue ? formatCurrency(effectiveDue) : "₹0.00"}
                    </div>
                    <span
                      className={`text-[9px] font-black uppercase tracking-wider ${
                        hasDue ? "text-rose-500" : "text-emerald-600"
                      }`}
                    >
                      {hasDue ? "PAYABLE" : "CLEAR"}
                    </span>
                  </div>
                </div>

                {/* Row 2: Bold Name + Contact */}
                <div>
                  <h3 className="font-black text-sm text-slate-900 dark:text-white leading-tight truncate">
                    {s.name}
                  </h3>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 truncate mt-0.5">
                    {s.contact_person}
                  </p>
                </div>

                {/* Row 3: Compact Info Pill Chips (like Orders item chips) */}
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <a
                    href={`tel:${s.phone}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    <Phone className="h-3 w-3 shrink-0" />
                    {s.phone}
                  </a>

                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-700/50 font-bold text-amber-700 dark:text-amber-300">
                    <RotateCcw className="h-3 w-3 shrink-0" />
                    {s.jars_in_custody || 0} Jars
                  </span>

                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-700/60 font-black text-indigo-700 dark:text-indigo-300">
                    <Droplets className="h-3 w-3 shrink-0" />
                    {fillUpsBySupplier[s.id] || 0} Fill-ups
                  </span>

                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-700/50 font-bold text-sky-700 dark:text-sky-300">
                    {st.poCount} PO{st.poCount === 1 ? "" : "s"}
                    {st.unpaidCount > 0 ? ` • ${st.unpaidCount} due` : ""}
                  </span>

                  {s.address && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-medium max-w-full truncate">
                      <MapPin className="h-3 w-3 shrink-0 text-rose-400" />
                      <span className="truncate">{s.address}</span>
                    </span>
                  )}
                </div>

                {/* Row 4: Full Bought / Paid / Due Financial Breakdown inside Card */}
                <div className="grid grid-cols-3 gap-1.5 text-center pt-0.5">
                  <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-white dark:bg-slate-900 p-2">
                    <span className="text-[9px] font-black uppercase text-sky-700 dark:text-sky-300 block">
                      Bought
                    </span>
                    <span className="text-xs font-black text-sky-700 dark:text-sky-300 truncate block mt-0.5">
                      {formatCurrency(st.bought)}
                    </span>
                  </div>

                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-white dark:bg-slate-900 p-2">
                    <span className="text-[9px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                      Paid
                    </span>
                    <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 truncate block mt-0.5">
                      {formatCurrency(st.paid)}
                    </span>
                  </div>

                  <div className={`rounded-xl border p-2 ${hasDue ? "border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-700/60" : "border-emerald-200 bg-white dark:bg-slate-900 dark:border-emerald-800/60"}`}>
                    <span className={`text-[9px] font-black uppercase block ${hasDue ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}`}>
                      Due
                    </span>
                    <span className={`text-xs font-black truncate block mt-0.5 ${hasDue ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                      {formatCurrency(effectiveDue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 4: Always-Visible Orders-Matched Action Bar */}
              <div className="grid grid-cols-2 sm:flex items-center gap-1.5 pt-1">
                <Button
                  size="sm"
                  onClick={() => openPaySupplierModal(s, undefined, hasDue ? effectiveDue : 0)}
                  className="h-9 px-3 text-xs bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-black rounded-xl cursor-pointer active:scale-95 transition-all gap-1 shadow-xs whitespace-nowrap"
                >
                  <Wallet className="h-3.5 w-3.5 shrink-0" />
                  {hasDue ? `Pay ${formatCurrency(effectiveDue)}` : "Pay"}
                </Button>

                <Link href={`/purchases?new=true&supplierId=${s.id}`} className="sm:flex-1">
                  <Button
                    size="sm"
                    className="w-full h-9 text-xs bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black rounded-xl cursor-pointer active:scale-95 transition-all gap-1 shadow-xs whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5 stroke-[3] shrink-0" />
                    New PO
                  </Button>
                </Link>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleOpenHistory(s)}
                  className="h-9 px-3 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-sky-50 text-sky-700 dark:text-sky-300 cursor-pointer gap-1"
                >
                  <History className="h-3.5 w-3.5" />
                  Audit
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleOpenEdit(s)}
                  className="h-9 px-3 sm:w-9 sm:p-0 shrink-0 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-sky-600 hover:bg-sky-50 cursor-pointer"
                  aria-label="Edit supplier"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span className="sm:hidden text-xs font-bold ml-1">Edit</span>
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSupplierToDelete(s)}
                  className="h-9 px-3 sm:w-9 sm:p-0 shrink-0 rounded-xl border-rose-200 dark:border-rose-800/60 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                  aria-label="Delete supplier"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="sm:hidden text-xs font-bold ml-1">Delete</span>
                </Button>
              </div>
            </div>
            );
          })}
        </div>
        {filtered.length > PAGE_SIZE && (
          <Pagination
            currentPage={currentPage}
            totalPages={Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        )}
        </>
      )}

      {/* Add Supplier Modal */}
      <Dialog
        isOpen={isAddModalOpen}
        onClose={() => !isSubmitting && setIsAddModalOpen(false)}
        className="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <Building2 className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
              Register Supplier / Plant (সাপ্লায়ার যোগ করুন)
            </h3>
          </div>

          <form onSubmit={handleCreateSupplier} noValidate className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">
                Supplier / Company Name *
              </label>
              <Input
                placeholder="e.g. Ganga Water Bottling & Purifiers"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (e.target.value.trim().length >= 2) setAddErrors((p) => ({ ...p, name: undefined }));
                }}
                error={addErrors.name}
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">
                  Contact Person *
                </label>
                <Input
                  placeholder="e.g. Ramesh Kumar"
                  value={contactPerson}
                  onChange={(e) => {
                    setContactPerson(e.target.value);
                    if (e.target.value.trim().length >= 2) setAddErrors((p) => ({ ...p, contactPerson: undefined }));
                  }}
                  error={addErrors.contactPerson}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">
                  Phone Number *
                </label>
                <Input
                  placeholder="e.g. 9845011223"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (e.target.value.trim().length >= 6) setAddErrors((p) => ({ ...p, phone: undefined }));
                  }}
                  error={addErrors.phone}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">Email</label>
                <Input
                  type="email"
                  placeholder="vendor@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">Payment Terms (Days)</label>
                <Input
                  type="number"
                  min="0"
                  max="180"
                  placeholder="15"
                  value={paymentTermsDays}
                  onChange={(e) => setPaymentTermsDays(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">Address / Bottling Location</label>
              <Input
                placeholder="e.g. Plot 42, Industrial Area, Phase 2"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddModalOpen(false)}
                disabled={isSubmitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
                className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs"
              >
                {isSubmitting ? "Registering..." : "Save Supplier"}
              </Button>
            </div>
          </form>
        </div>
      </Dialog>

      {/* Edit Supplier Modal */}
      <Dialog
        isOpen={isEditModalOpen}
        onClose={() => !isSubmitting && setIsEditModalOpen(false)}
        className="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <Pencil className="h-4 w-4 text-cyan-600" />
              Edit Supplier Details
            </h3>
          </div>

          <form onSubmit={handleUpdateSupplier} noValidate className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">Company Name *</label>
              <Input
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  if (e.target.value.trim().length >= 2) setEditErrors((p) => ({ ...p, name: undefined }));
                }}
                error={editErrors.name}
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">Contact Person *</label>
                <Input
                  value={editContactPerson}
                  onChange={(e) => {
                    setEditContactPerson(e.target.value);
                    if (e.target.value.trim().length >= 2) setEditErrors((p) => ({ ...p, contactPerson: undefined }));
                  }}
                  error={editErrors.contactPerson}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">Phone *</label>
                <Input
                  value={editPhone}
                  onChange={(e) => {
                    setEditPhone(e.target.value);
                    if (e.target.value.trim().length >= 6) setEditErrors((p) => ({ ...p, phone: undefined }));
                  }}
                  error={editErrors.phone}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">Email</label>
                <Input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-foreground">Payment Terms (Days)</label>
                <Input
                  type="number"
                  min="0"
                  max="180"
                  value={editPaymentTermsDays}
                  onChange={(e) => setEditPaymentTermsDays(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-foreground">Address</label>
              <Input
                value={editAddress}
                onChange={(e) => setEditAddress(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="editIsActive"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
                className="rounded border-border text-cyan-600 focus:ring-cyan-500"
              />
              <label htmlFor="editIsActive" className="text-xs font-bold text-foreground cursor-pointer">
                Active Procurement Partner
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEditModalOpen(false)}
                disabled={isSubmitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting}
                className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs"
              >
                {isSubmitting ? "Saving..." : "Update Supplier"}
              </Button>
            </div>
          </form>
        </div>
      </Dialog>

      {/* Supplier History & Payables Dialog */}
      <Dialog
        isOpen={!!selectedSupplierForHistory}
        onClose={() => setSelectedSupplierForHistory(null)}
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <div>
              <h3 className="font-black text-base text-foreground flex items-center gap-2">
                <History className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
                {selectedSupplierForHistory?.name} — Procurement History
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Wholesale purchase orders, goods receipts, and payments recorded with this supplier.
              </p>
            </div>
          </div>

          {isLoadingHistory ? (
            <LoadingState message="Loading supplier financial ledger..." />
          ) : (
            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              {/* Complete Financial Audit Snapshot */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-2.5 text-center">
                  <span className="text-[9px] uppercase font-black text-sky-700 dark:text-sky-300 block">
                    Total Bought
                  </span>
                  <span className="text-sm font-black text-sky-700 dark:text-sky-300">
                    {formatCurrency(historyPurchases.reduce((sum, p) => sum + Number(p.total_amount || 0), 0))}
                  </span>
                </div>
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-2.5 text-center">
                  <span className="text-[9px] uppercase font-black text-emerald-700 dark:text-emerald-300 block">
                    Total Paid
                  </span>
                  <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                    {formatCurrency(historyPayments.reduce((sum, pay) => sum + Number(pay.amount || 0), 0))}
                  </span>
                </div>
                <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 p-2.5 text-center">
                  <span className="text-[9px] uppercase font-black text-rose-700 dark:text-rose-300 block">
                    Remaining Due
                  </span>
                  <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                    {formatCurrency(selectedSupplierForHistory?.current_payable || 0)}
                  </span>
                </div>
                <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 text-center">
                  <span className="text-[9px] uppercase font-black text-indigo-700 dark:text-indigo-300 block">
                    Jar Fill-ups
                  </span>
                  <span className="text-sm font-black text-indigo-700 dark:text-indigo-300 tabular-nums">
                    {historyFillUps.reduce((sum, f) => sum + Number(f.quantity || 0), 0)}
                  </span>
                </div>
              </div>

              {/* Jar Fill-ups Section (Count Only) */}
              <div className="space-y-2 pt-2 border-t border-border">
                <h4 className="text-xs font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <Droplets className="h-3.5 w-3.5" />
                  Jar Fill-ups ({historyFillUps.reduce((sum, f) => sum + Number(f.quantity || 0), 0)})
                </h4>
                {historyFillUps.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No jar fill-ups recorded for this vendor yet.</p>
                ) : (
                  <div className="space-y-2">
                    {historyFillUps.map((f) => (
                      <div
                        key={f.id}
                        className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/20 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-indigo-900 dark:text-indigo-200">
                              Jar Fill-up
                            </span>
                            {f.staff_name && (
                              <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                by {f.staff_name}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground block mt-0.5">
                            {formatISTDateTime(f.created_at)}
                          </span>
                          {f.notes && (
                            <span className="text-[11px] text-slate-600 dark:text-slate-400 block mt-0.5 truncate">
                              {f.notes}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="inline-flex items-center justify-center min-w-[44px] h-9 px-2.5 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white font-black text-sm tabular-nums shadow-xs">
                            {f.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingFillUp(f);
                              setEditFillSupplierId(f.supplier_id);
                              setEditFillQty(String(f.quantity));
                              setEditFillNotes(f.notes || "");
                            }}
                            className="h-9 w-9 rounded-xl border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 flex items-center justify-center hover:bg-indigo-100 cursor-pointer"
                            title="Edit Jar Fill-up"
                            aria-label="Edit Jar Fill-up"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRevertingFillUp(f);
                              setRevertReason("");
                            }}
                            className="h-9 w-9 rounded-xl border border-rose-200 dark:border-rose-700 bg-white dark:bg-slate-800 text-rose-600 dark:text-rose-400 flex items-center justify-center hover:bg-rose-50 cursor-pointer"
                            title="Revert / Remove mistaken Jar Fill-up"
                            aria-label="Revert Jar Fill-up"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Purchase Orders Audit with Items & Inline Pay */}
              <div className="space-y-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Purchase Orders Audit ({historyPurchases.length})
                </h4>
                {historyPurchases.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No purchase orders found.</p>
                ) : (
                  <div className="space-y-2">
                    {historyPurchases.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl border border-border bg-white dark:bg-slate-900 space-y-2 text-xs shadow-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-black text-foreground">{p.po_number}</span>
                              <Badge variant={p.status === "RECEIVED" ? "success" : "outline"} className="text-[9px]">
                                {p.status}
                              </Badge>
                            </div>
                            <span className="text-[11px] text-muted-foreground block mt-0.5">
                              {p.purchase_date}
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="font-black text-foreground block">
                              {formatCurrency(p.total_amount)}
                            </span>
                            {p.balance_due > 0 ? (
                              <span className="text-[10px] text-rose-600 font-black block">
                                Due: {formatCurrency(p.balance_due)}
                              </span>
                            ) : (
                              <span className="text-[10px] text-emerald-600 font-black block">Paid</span>
                            )}
                          </div>
                        </div>

                        {/* Items bought */}
                        <div className="flex flex-wrap gap-1">
                          {(p.items || []).map((it, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300"
                            >
                              {it.product_name || "Item"} × {it.quantity_ordered}
                            </span>
                          ))}
                        </div>

                        {p.balance_due > 0 && selectedSupplierForHistory && (
                          <div className="flex items-center justify-between pt-1 border-t border-border/60">
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              Paid: {formatCurrency(p.amount_paid || 0)}
                            </span>
                            <Button
                              size="sm"
                              onClick={() => openPaySupplierModal(selectedSupplierForHistory, p)}
                              className="h-7 px-3 text-[11px] font-black rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 text-white cursor-pointer gap-1"
                            >
                              <Wallet className="h-3 w-3" />
                              Pay {formatCurrency(p.balance_due)}
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payments List */}
              <div className="space-y-2 pt-2 border-t border-border">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Recorded Payments ({historyPayments.length})
                </h4>
                {historyPayments.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">No payments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {historyPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="p-3 rounded-xl border border-border bg-card flex items-center justify-between text-xs"
                      >
                        <div>
                          <span className="font-bold text-foreground">
                            {pay.payment_method}
                          </span>
                          {pay.reference_number && (
                            <span className="text-[11px] text-muted-foreground font-mono ml-2">
                              Ref: {pay.reference_number}
                            </span>
                          )}
                          <span className="text-[11px] text-muted-foreground block mt-0.5">
                            {pay.payment_date}
                          </span>
                        </div>
                        <span className="font-black text-emerald-600 dark:text-emerald-400 text-sm">
                          {formatCurrency(pay.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-border">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSelectedSupplierForHistory(null)}
              className="text-xs"
            >
              Close
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Pay Supplier Due Dialog */}
      <Dialog
        isOpen={Boolean(paySupplier)}
        onClose={() => !isPayingSupplier && setPaySupplier(null)}
        title={paySupplier ? `Pay ${paySupplier.name}` : "Pay Supplier"}
        description={
          payPurchase
            ? `Settling PO #${payPurchase.po_number} (Due: ${formatCurrency(payPurchase.balance_due)})`
            : "Settle outstanding supplier payable & update audit ledger"
        }
      >
        <form onSubmit={handleConfirmPaySupplier} className="space-y-3">
          <Input
            label="Amount to Pay (₹)"
            type="number"
            step="0.01"
            min="0.01"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            required
          />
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
          <Input
            label="Reference / UTR # (Optional)"
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
            placeholder="e.g. UPI-928374"
          />
          <Input
            label="Notes (Optional)"
            value={payNotes}
            onChange={(e) => setPayNotes(e.target.value)}
            placeholder="Any payment remarks"
          />
          <Button
            type="submit"
            disabled={isPayingSupplier}
            className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black gap-1.5 cursor-pointer"
          >
            <Wallet className="h-4 w-4" />
            Confirm Payment
          </Button>
        </form>
      </Dialog>

      {/* Delete Supplier Confirmation Dialog */}
      <Dialog
        isOpen={Boolean(supplierToDelete)}
        onClose={() => !isDeletingSupplier && setSupplierToDelete(null)}
        title="Delete Supplier?"
        description={
          supplierToDelete
            ? `Are you sure you want to delete "${supplierToDelete.name}"?`
            : ""
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs font-semibold text-rose-800 dark:text-rose-200">
            This permanently removes the supplier if they have no purchase orders or payment history. Suppliers with existing POs or payments cannot be deleted to protect your audit trail.
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSupplierToDelete(null)}
              disabled={isDeletingSupplier}
              className="h-10 px-4 rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmDeleteSupplier}
              disabled={isDeletingSupplier}
              className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isDeletingSupplier ? "Deleting..." : "Delete Supplier"}
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Edit Jar Fill-up Dialog */}
      <Dialog
        isOpen={Boolean(editingFillUp)}
        onClose={() => !isSavingFillUp && setEditingFillUp(null)}
        title="Edit Jar Fill-up (ভুল সংশোধন)"
        description="Correct vendor or jar count. Changes are synced with stock and logged in Audit Trail."
      >
        <form onSubmit={handleConfirmEditFillUp} className="space-y-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200">
              Vendor / Plant
            </label>
            <select
              value={editFillSupplierId}
              onChange={(e) => setEditFillSupplierId(e.target.value)}
              className="w-full h-11 rounded-xl border-2 border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm font-bold"
              required
            >
              {suppliers.map((sup) => (
                <option key={sup.id} value={sup.id}>
                  {sup.name}
                </option>
              ))}
            </select>
          </div>
          <Input
            label="Jar Fill-up Quantity"
            type="number"
            min="1"
            step="1"
            value={editFillQty}
            onChange={(e) => setEditFillQty(e.target.value)}
            required
          />
          <Input
            label="Notes (Optional)"
            value={editFillNotes}
            onChange={(e) => setEditFillNotes(e.target.value)}
            placeholder="Reason for correction"
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingFillUp(null)}
              disabled={isSavingFillUp}
              className="h-10 px-4 rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSavingFillUp}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-600 text-white text-xs font-black cursor-pointer"
            >
              {isSavingFillUp ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Revert / Remove Mistaken Jar Fill-up Dialog */}
      <Dialog
        isOpen={Boolean(revertingFillUp)}
        onClose={() => !isRevertingFillUp && setRevertingFillUp(null)}
        title="Revert Jar Fill-up (ভুল রিফিল বাতিল)"
        description="Removes this entry from vendor khata, moves jars back Filled → Empty, lowers staff work log count, and logs the revert in Audit Trail."
      >
        <form onSubmit={handleConfirmRevertFillUp} className="space-y-3">
          {revertingFillUp && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs font-bold text-rose-900 dark:text-rose-200">
              Revert <strong>{revertingFillUp.quantity} jar fill-up</strong>
              {revertingFillUp.staff_name ? ` logged by ${revertingFillUp.staff_name}` : ""}?
            </div>
          )}
          <Input
            label="Reason (Optional)"
            value={revertReason}
            onChange={(e) => setRevertReason(e.target.value)}
            placeholder="e.g. Entered wrong vendor or duplicate entry"
          />
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setRevertingFillUp(null)}
              disabled={isRevertingFillUp}
              className="h-10 px-4 rounded-xl text-xs font-bold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isRevertingFillUp}
              className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isRevertingFillUp ? "Reverting..." : "Revert & Log"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
