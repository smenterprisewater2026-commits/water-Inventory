"use client";

import * as React from "react";
import {
  ShoppingBag,
  CreditCard,
  FileText,
  Plus,
  Search,
  RefreshCw,
  Eye,
  Package,
  Trash2,
  Boxes,
} from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { LoadingState } from "@/components/ui/LoadingState";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import {
  getPurchasesPageData,
  createPurchase,
  markPurchaseReceived,
  recordSupplierPayment,
  getSupplierPayments,
  cancelPurchase,
} from "@/modules/purchases/purchase.service";
import {
  PurchaseRecord,
  CreatePurchaseInput,
  SupplierPaymentRecord,
} from "@/modules/purchases/purchase.schema";
import { SupplierRecord } from "@/modules/suppliers/supplier.schema";
import { ProductRecord } from "@/modules/products/product.schema";
import { formatCurrency } from "@/lib/utils";

interface PurchaseItemFormRow {
  product_id: string;
  quantity_ordered: number;
  unit_cost: number;
  gst_rate: number;
}

interface ReceiveItemFormRow {
  product_id: string;
  product_name: string;
  quantity_ordered: number;
  quantity_already_received: number;
  quantity_outstanding: number;
  quantity_to_receive: number;
}

// Module-level client cache for instant purchases navigation
const PURCHASES_STORAGE_KEY = "aquatrack_purchases_cache_v2";

let cachedPurchasesState: {
  purchases: PurchaseRecord[];
  suppliers: SupplierRecord[];
  products: ProductRecord[];
  timestamp: number;
} | null = null;

function getInitialPurchasesData() {
  if (cachedPurchasesState && cachedPurchasesState.purchases.length > 0) {
    return cachedPurchasesState;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(PURCHASES_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.purchases)) {
          cachedPurchasesState = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore cache error
    }
  }
  return null;
}

export default function PurchasesPage() {
  const { addToast } = useToast();
  const initialCache = React.useMemo(() => getInitialPurchasesData(), []);

  // Primary Data with instant cache initialization
  const [purchases, setPurchases] = React.useState<PurchaseRecord[]>(() => initialCache?.purchases || []);
  const [suppliers, setSuppliers] = React.useState<SupplierRecord[]>(() => initialCache?.suppliers || []);
  const [products, setProducts] = React.useState<ProductRecord[]>(() => initialCache?.products || []);

  // State
  const [isLoading, setIsLoading] = React.useState<boolean>(() => !initialCache);
  const [isRefreshing, setIsRefreshing] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");

  // Create Purchase Order Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false);
  const [autoReceiveStock, setAutoReceiveStock] = React.useState(true);
  const [selectedSupplierId, setSelectedSupplierId] = React.useState("");
  const [poNumber, setPoNumber] = React.useState("");
  const [invoiceNumber, setInvoiceNumber] = React.useState("");
  const [purchaseDate, setPurchaseDate] = React.useState(new Date().toISOString().split("T")[0]);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = React.useState("");
  const [poNotes, setPoNotes] = React.useState("");
  const [createItemRows, setCreateItemRows] = React.useState<PurchaseItemFormRow[]>([]);
  const [markPaidNow, setMarkPaidNow] = React.useState(false);
  const [paidNowMethod, setPaidNowMethod] = React.useState<"CASH" | "UPI" | "BANK_TRANSFER">("CASH");
  const [paidNowRef, setPaidNowRef] = React.useState("");
  const [isSubmittingPO, setIsSubmittingPO] = React.useState(false);
  const [poErrors, setPoErrors] = React.useState<{
    supplier?: string;
    purchaseDate?: string;
    items?: string;
  }>({});

  // Goods Receipt Modal
  const [isReceiveModalOpen, setIsReceiveModalOpen] = React.useState(false);
  const [purchaseToReceive, setPurchaseToReceive] = React.useState<PurchaseRecord | null>(null);
  const [receiveRows, setReceiveRows] = React.useState<ReceiveItemFormRow[]>([]);
  const [isSubmittingReceipt, setIsSubmittingReceipt] = React.useState(false);

  // Supplier Payment Modal
  const [isPaymentModalOpen, setIsPaymentModalOpen] = React.useState(false);
  const [purchaseToPay, setPurchaseToPay] = React.useState<PurchaseRecord | null>(null);
  const [paymentAmount, setPaymentAmount] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<"BANK_TRANSFER" | "UPI" | "CASH">("BANK_TRANSFER");
  const [paymentReference, setPaymentReference] = React.useState("");
  const [paymentDate, setPaymentDate] = React.useState(new Date().toISOString().split("T")[0]);
  const [paymentNotes, setPaymentNotes] = React.useState("");
  const [isSubmittingPayment, setIsSubmittingPayment] = React.useState(false);
  const [payErrors, setPayErrors] = React.useState<{
    amount?: string;
    date?: string;
  }>({});

  // Purchase Details Modal
  const [isDetailsModalOpen, setIsDetailsModalOpen] = React.useState(false);
  const [activePurchaseDetails, setActivePurchaseDetails] = React.useState<PurchaseRecord | null>(null);
  const [purchasePayments, setPurchasePayments] = React.useState<SupplierPaymentRecord[]>([]);
  const [isLoadingPayments, setIsLoadingPayments] = React.useState(false);

  // Cancel Purchase Order
  const [purchaseToCancel, setPurchaseToCancel] = React.useState<PurchaseRecord | null>(null);
  const [isCancellingPurchase, setIsCancellingPurchase] = React.useState(false);

  useSubmitLoadingSync(isSubmittingPO, "Creating Purchase Order...", "পারচেজ অর্ডার তৈরি হচ্ছে...");
  useSubmitLoadingSync(isSubmittingReceipt, "Receiving Stock...", "মাল গোডাউনে জমা হচ্ছে...");
  useSubmitLoadingSync(isSubmittingPayment, "Recording Payment...", "পেমেন্ট সংরক্ষণ হচ্ছে...");
  useSubmitLoadingSync(isCancellingPurchase, "Cancelling Purchase...", "পারচেজ অর্ডার বাতিল হচ্ছে...");

  // Load Data
  const loadData = React.useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setIsRefreshing(true);
    } else if (!cachedPurchasesState || cachedPurchasesState.purchases.length === 0) {
      setIsLoading(true);
    }
    setLoadError(null);
    try {
      const batchedRes = await getPurchasesPageData();

      if (!batchedRes.success || !batchedRes.data) {
        throw new Error(batchedRes.error || "Failed to load purchases.");
      }

      const freshPurchases = batchedRes.data.purchases || [];
      const freshSuppliers = (batchedRes.data.suppliers || []) as unknown as SupplierRecord[];
      const freshProducts = (batchedRes.data.products || []) as unknown as ProductRecord[];

      setPurchases(freshPurchases);
      setSuppliers(freshSuppliers);
      setProducts(freshProducts);

      const freshState = {
        purchases: freshPurchases,
        suppliers: freshSuppliers,
        products: freshProducts,
        timestamp: Date.now(),
      };
      cachedPurchasesState = freshState;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(PURCHASES_STORAGE_KEY, JSON.stringify(freshState));
        } catch {
          // Ignore
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load purchase data.";
      if (!cachedPurchasesState || cachedPurchasesState.purchases.length === 0) {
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

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("new") === "true" && suppliers.length > 0) {
        handleOpenCreateModal();
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suppliers.length, products.length]);

  // Open Create PO Modal
  const handleOpenCreateModal = () => {
    setSelectedSupplierId(suppliers[0]?.id || "");
    const generatedPo = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    setPoNumber(generatedPo);
    setInvoiceNumber("");
    setPurchaseDate(new Date().toISOString().split("T")[0]);
    setExpectedDeliveryDate("");
    setPoNotes("");
    setAutoReceiveStock(true);
    setMarkPaidNow(false);
    setPaidNowMethod("CASH");
    setPaidNowRef("");
    setPoErrors({});

    // Initialize with first product or reusable jar
    const defaultProduct = products.find((p) => p.is_reusable_jar) || products[0];
    if (defaultProduct) {
      setCreateItemRows([
        {
          product_id: defaultProduct.id,
          quantity_ordered: 50,
          unit_cost: Number(defaultProduct.cost_price || defaultProduct.default_sale_price || 100),
          gst_rate: Number(defaultProduct.gst_rate || 0),
        },
      ]);
    } else {
      setCreateItemRows([]);
    }

    setIsCreateModalOpen(true);
  };

  // Add line item to Create PO
  const handleAddCreateRow = () => {
    const selectedIds = new Set(createItemRows.map((r) => r.product_id));
    const nextProd = products.find((p) => !selectedIds.has(p.id)) || products[0];

    if (!nextProd) {
      addToast({
        type: "info",
        title: "All Products Added",
        message: "All active products have already been added as line items.",
      });
      return;
    }

    setCreateItemRows((prev) => [
      ...prev,
      {
        product_id: nextProd.id,
        quantity_ordered: 10,
        unit_cost: Number(nextProd.cost_price || nextProd.default_sale_price || 100),
        gst_rate: Number(nextProd.gst_rate || 0),
      },
    ]);
  };

  // Remove line item from Create PO
  const handleRemoveCreateRow = (index: number) => {
    if (createItemRows.length <= 1) {
      addToast({
        type: "info",
        title: "Minimum Item Required",
        message: "A purchase order must contain at least one line item.",
      });
      return;
    }
    setCreateItemRows((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Update line item product
  const handleCreateRowProductChange = (index: number, newProductId: string) => {
    const isDuplicate = createItemRows.some(
      (r, idx) => idx !== index && r.product_id === newProductId
    );
    if (isDuplicate) {
      addToast({
        type: "info",
        title: "Duplicate Product",
        message: "This product is already in the purchase order. Update its quantity instead.",
      });
      return;
    }

    const prod = products.find((p) => p.id === newProductId);
    if (!prod) return;

    setCreateItemRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== index) return r;
        return {
          ...r,
          product_id: prod.id,
          unit_cost: Number(prod.cost_price || prod.default_sale_price || 100),
          gst_rate: Number(prod.gst_rate || 0),
        };
      })
    );
  };

  // Live Totals for Create PO Modal
  const createSummary = React.useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    let totalUnits = 0;

    createItemRows.forEach((row) => {
      const lineSubtotal = row.quantity_ordered * row.unit_cost;
      const lineTax = (lineSubtotal * row.gst_rate) / 100;
      subtotal += lineSubtotal;
      taxTotal += lineTax;
      totalUnits += row.quantity_ordered;
    });

    const totalAmount = subtotal + taxTotal;

    return {
      subtotal: Math.round(subtotal * 100) / 100,
      taxTotal: Math.round(taxTotal * 100) / 100,
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalUnits,
    };
  }, [createItemRows]);

  // Submit Create PO
  const handleSubmitCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { supplier?: string; purchaseDate?: string; items?: string } = {};
    if (!selectedSupplierId) {
      errs.supplier = "Please select a supplier.";
    }
    if (!purchaseDate) {
      errs.purchaseDate = "Purchase date is required.";
    }
    if (createItemRows.length === 0) {
      errs.items = "Purchase order must contain at least one line item.";
    }

    if (Object.keys(errs).length > 0) {
      setPoErrors(errs);
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errs)[0],
      });
      return;
    }
    setPoErrors({});

    // Validation checks
    const productSet = new Set<string>();
    for (const row of createItemRows) {
      if (!row.product_id) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "All rows must have a valid product selected.",
        });
        return;
      }
      if (row.quantity_ordered <= 0) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "Quantity ordered must be greater than zero.",
        });
        return;
      }
      if (row.unit_cost < 0) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "Unit cost cannot be negative.",
        });
        return;
      }
      if (productSet.has(row.product_id)) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "Duplicate product line detected.",
        });
        return;
      }
      productSet.add(row.product_id);
    }

    setIsSubmittingPO(true);
    try {
      const itemsPayload = createItemRows.map((row) => {
        const prod = products.find((p) => p.id === row.product_id);
        const lineSubtotal = row.quantity_ordered * row.unit_cost;
        const lineTax = Math.round(((lineSubtotal * row.gst_rate) / 100) * 100) / 100;
        const lineTotal = Math.round((lineSubtotal + lineTax) * 100) / 100;

        return {
          product_id: row.product_id,
          product_name: prod?.name || "Product",
          quantity_ordered: row.quantity_ordered,
          quantity_received: 0,
          unit_cost: row.unit_cost,
          gst_rate: row.gst_rate,
          tax_rate: row.gst_rate,
          tax_amount: lineTax,
          total_cost: lineTotal,
          total_amount: lineTotal,
        };
      });

      const input: CreatePurchaseInput = {
        supplier_id: selectedSupplierId,
        po_number: poNumber.trim() || undefined,
        invoice_number: invoiceNumber.trim() || undefined,
        status: "ORDERED",
        auto_receive: autoReceiveStock,
        purchase_date: purchaseDate,
        expected_delivery_date: expectedDeliveryDate || undefined,
        notes: poNotes.trim() || undefined,
        items: itemsPayload,
      };

      const res = await createPurchase(input);

      if (!res.success || !res.data) {
        throw new Error(res.error || "Failed to create purchase order.");
      }

      let paidRecorded = false;
      if (markPaidNow && res.data.total_amount > 0) {
        const payRes = await recordSupplierPayment({
          supplier_id: selectedSupplierId,
          purchase_id: res.data.id,
          amount: Number(res.data.total_amount),
          payment_method: paidNowMethod,
          payment_date: purchaseDate,
          reference_number: paidNowRef.trim() || undefined,
          notes: `Paid at purchase order creation (${res.data.po_number})`,
        });
        if (payRes.success) {
          paidRecorded = true;
        } else {
          addToast({
            type: "warning",
            title: "PO Created, Payment Pending",
            message: payRes.error || "PO was created, please record payment from the Pay button.",
          });
        }
      }

      addToast({
        type: "success",
        title: paidRecorded
          ? "PO Created & Paid in Full"
          : autoReceiveStock
          ? "Stock Added to Inventory (গুদামে স্টক জমা হয়েছে)"
          : "Purchase Order Created",
        message: paidRecorded
          ? `PO #${res.data.po_number} paid (${formatCurrency(res.data.total_amount)} via ${paidNowMethod}). Zero due added to supplier!`
          : autoReceiveStock
          ? `PO #${res.data.po_number} placed & ${createSummary.totalUnits} items directly added to warehouse stock!`
          : `PO #${res.data.po_number} successfully placed in ORDERED status.`,
      });

      setIsCreateModalOpen(false);
      void loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "PO creation failed.";
      addToast({
        type: "error",
        title: "Purchase Order Failed",
        message: msg,
      });
    } finally {
      setIsSubmittingPO(false);
    }
  };

  // Open Receive Goods Modal
  const handleOpenReceiveModal = (p: PurchaseRecord) => {
    setPurchaseToReceive(p);
    const rows: ReceiveItemFormRow[] = p.items.map((item) => {
      const ordered = item.quantity_ordered;
      const alreadyReceived = item.quantity_received || 0;
      const outstanding = Math.max(0, ordered - alreadyReceived);
      return {
        product_id: item.product_id,
        product_name: item.product_name || "Product",
        quantity_ordered: ordered,
        quantity_already_received: alreadyReceived,
        quantity_outstanding: outstanding,
        quantity_to_receive: outstanding, // default to receive all remaining
      };
    });
    setReceiveRows(rows);
    setIsReceiveModalOpen(true);
  };

  // Cancel an unreceived purchase order
  const handleCancelPurchase = async () => {
    if (!purchaseToCancel) return;

    const target = purchaseToCancel;
    setIsCancellingPurchase(true);
    const res = await cancelPurchase(target.id);
    setIsCancellingPurchase(false);

    if (res.success) {
      setPurchaseToCancel(null);
      addToast({
        type: "success",
        title: "Purchase Order Cancelled",
        message: `${target.po_number} was cancelled. No stock or ledger impact was posted.`,
      });
      await loadData();
    } else {
      addToast({
        type: "error",
        title: "Cancel Failed",
        message: res.error || "Could not cancel this purchase order.",
      });
    }
  };

  // Submit Goods Receipt
  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchaseToReceive) return;

    // Filter items with quantity_to_receive > 0
    const itemsToReceive = receiveRows
      .filter((r) => r.quantity_to_receive > 0)
      .map((r) => ({
        product_id: r.product_id,
        quantity_received: r.quantity_to_receive,
      }));

    if (itemsToReceive.length === 0) {
      addToast({
        type: "error",
        title: "No Quantities Entered",
        message: "Please enter at least one positive quantity to receive.",
      });
      return;
    }

    // Ensure no quantity exceeds outstanding
    for (const r of receiveRows) {
      if (r.quantity_to_receive > r.quantity_outstanding) {
        addToast({
          type: "error",
          title: "Over-Receipt Exceeded",
          message: `Received quantity for ${r.product_name} exceeds remaining ordered quantity (${r.quantity_outstanding}).`,
        });
        return;
      }
    }

    setIsSubmittingReceipt(true);
    try {
      const res = await markPurchaseReceived({
        purchase_id: purchaseToReceive.id,
        items: itemsToReceive,
      });

      if (!res.success) {
        throw new Error(res.error || "Failed to receive goods.");
      }

      addToast({
        type: "success",
        title: "Goods Received & Stock Updated",
        message: `Recorded receipt of goods. Warehouse inventory and supplier payable liability updated.`,
      });

      setIsReceiveModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Goods receipt failed.";
      addToast({
        type: "error",
        title: "Receipt Failed",
        message: msg,
      });
    } finally {
      setIsSubmittingReceipt(false);
    }
  };

  // Open Pay Supplier Modal
  const handleOpenPaymentModal = (p: PurchaseRecord) => {
    setPurchaseToPay(p);
    setPaymentAmount(String(p.balance_due));
    setPaymentMethod("BANK_TRANSFER");
    setPaymentReference("");
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentNotes("");
    setPayErrors({});
    setIsPaymentModalOpen(true);
  };

  // Submit Supplier Payment
  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchaseToPay) return;

    const amount = Number(paymentAmount);
    const errs: { amount?: string; date?: string } = {};
    if (!paymentAmount || isNaN(amount) || amount <= 0) {
      errs.amount = "Payment amount must be greater than zero.";
    } else if (amount > purchaseToPay.balance_due) {
      errs.amount = `Cannot exceed balance due (${formatCurrency(purchaseToPay.balance_due)}).`;
    }
    if (!paymentDate) {
      errs.date = "Payment date is required.";
    }

    if (Object.keys(errs).length > 0) {
      setPayErrors(errs);
      addToast({
        type: "error",
        title: "Invalid Payment Details",
        message: Object.values(errs)[0],
      });
      return;
    }
    setPayErrors({});

    setIsSubmittingPayment(true);
    try {
      const res = await recordSupplierPayment({
        supplier_id: purchaseToPay.supplier_id,
        purchase_id: purchaseToPay.id,
        amount,
        payment_method: paymentMethod,
        payment_date: paymentDate,
        reference_number: paymentReference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
      });

      if (!res.success) {
        throw new Error(res.error || "Failed to record payment.");
      }

      addToast({
        type: "success",
        title: "Supplier Payment Settled",
        message: `Recorded payment of ${formatCurrency(amount)} via ${paymentMethod}. Accounts payable balance reduced.`,
      });

      setIsPaymentModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Payment submission failed.";
      addToast({
        type: "error",
        title: "Payment Failed",
        message: msg,
      });
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Open Details Modal
  const handleOpenDetailsModal = async (p: PurchaseRecord) => {
    setActivePurchaseDetails(p);
    setIsDetailsModalOpen(true);
    setIsLoadingPayments(true);
    try {
      const res = await getSupplierPayments({ purchaseId: p.id });
      if (res.success && res.data) {
        setPurchasePayments(res.data);
      } else {
        setPurchasePayments([]);
      }
    } catch {
      setPurchasePayments([]);
    } finally {
      setIsLoadingPayments(false);
    }
  };

  // Filtered Purchases
  const [currentPage, setCurrentPage] = React.useState(1);
  const PAGE_SIZE = 10;

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const filteredPurchases = React.useMemo(() => {
    return purchases.filter((p) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.po_number.toLowerCase().includes(q) ||
        (p.invoice_number && p.invoice_number.toLowerCase().includes(q)) ||
        (p.supplier_name && p.supplier_name.toLowerCase().includes(q)) ||
        (p.notes && p.notes.toLowerCase().includes(q));

      const matchesStatus = statusFilter === "ALL" || p.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [purchases, searchQuery, statusFilter]);

  // Status Tab Counts
  const statusCounts = React.useMemo(() => {
    const counts: Record<string, number> = { ALL: purchases.length };
    purchases.forEach((p) => {
      counts[p.status] = (counts[p.status] || 0) + 1;
    });
    return counts;
  }, [purchases]);

  // Overall Financial KPIs
  const kpis = React.useMemo(() => {
    const totalProcurement = purchases.reduce((sum, p) => sum + p.total_amount, 0);
    const totalPaid = purchases.reduce((sum, p) => sum + p.amount_paid, 0);
    const totalPayables = purchases.reduce((sum, p) => sum + p.balance_due, 0);
    const pendingReceiptCount = purchases.filter(
      (p) => p.status === "ORDERED" || p.status === "PARTIALLY_RECEIVED"
    ).length;

    return {
      totalProcurement,
      totalPaid,
      totalPayables,
      pendingReceiptCount,
    };
  }, [purchases]);

  if (isLoading && purchases.length === 0) {
    return <LoadingState fullPage message="Loading Purchase Orders..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4 max-w-7xl mx-auto pb-16">
      {/* 1. UNIFORM ORDERS-MATCHED SKY→BLUE→INDIGO HEADER */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 p-3.5 sm:p-5 text-white shadow-md">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold text-white mb-1.5">
              <ShoppingBag className="h-3.5 w-3.5 text-sky-100" />
              <span>সাপ্লায়ার পারচেজ ও স্টক জমা</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Purchase Orders & Stock
            </h1>
            <p className="text-[11px] sm:text-xs text-sky-100 font-medium mt-0.5 max-w-2xl">
              Procure wholesale water, jar assets, and bottles directly into warehouse stock.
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

            <Button
              size="sm"
              onClick={handleOpenCreateModal}
              className="h-9 bg-white text-blue-700 hover:bg-sky-50 font-black text-xs shadow-sm cursor-pointer active:scale-95 transition-all"
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              + New PO
            </Button>
          </div>
        </div>
      </div>

      {/* 2. ORDERS/SUPPLIERS-MATCHED COMPACT 4-COLUMN MINI-KPI STRIP */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Total
          </span>
          <div className="text-xs sm:text-xl font-black text-slate-900 dark:text-white leading-tight mt-0.5 truncate">
            {formatCurrency(kpis.totalProcurement)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Paid
          </span>
          <div className="text-xs sm:text-xl font-black text-emerald-600 dark:text-emerald-400 leading-tight mt-0.5 truncate">
            {formatCurrency(kpis.totalPaid)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Payable
          </span>
          <div className={`text-xs sm:text-xl font-black leading-tight mt-0.5 truncate ${kpis.totalPayables > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {formatCurrency(kpis.totalPayables)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card px-2 py-2.5 text-center shadow-xs">
          <span className="text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
            Pending
          </span>
          <div className="text-sm sm:text-xl font-black text-amber-500 leading-tight mt-0.5">
            {kpis.pendingReceiptCount}
          </div>
        </div>
      </div>

      {/* 3. COMPACT FILTER & SEARCH BAR (Orders/Suppliers-matched) */}
      <div className="rounded-2xl border border-sky-200/90 dark:border-sky-700/50 bg-white dark:bg-card p-2.5 sm:p-3 shadow-xs space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-600 pointer-events-none" />
          <Input
            placeholder="Search PO #, supplier, invoice..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 text-xs h-10 rounded-xl border-sky-200 dark:border-slate-700"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-nowrap py-0.5">
          {["ALL", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "DRAFT", "CANCELLED"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-black transition-all flex items-center gap-1.5 shrink-0 touch-manipulation cursor-pointer whitespace-nowrap ${
                statusFilter === st
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-sky-50 text-sky-800 border border-sky-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              }`}
            >
              <span>{st === "PARTIALLY_RECEIVED" ? "PARTIAL" : st.replace(/_/g, " ")}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                  statusFilter === st
                    ? "bg-white/25 text-white"
                    : "bg-white text-sky-700 dark:bg-slate-900 dark:text-slate-300"
                }`}
              >
                {statusCounts[st] || 0}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Purchases Data Table */}
      <Card className="border-border shadow-xs">
        <CardHeader className="p-5 pb-3">
          <CardTitle className="text-base font-bold flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Procurement Ledger & Inward Verification
          </CardTitle>
          <CardDescription className="text-xs">
            Purchase orders track commercial commitments. Inventory and Accounts Payable are recognized upon warehouse receipt.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading && purchases.length === 0 ? (
            <LoadingState message="Loading procurement records and inward receipts..." />
          ) : loadError && purchases.length === 0 ? (
            <ErrorState message={loadError} onRetry={() => loadData(true)} />
          ) : filteredPurchases.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="No purchases found"
              description={
                searchQuery || statusFilter !== "ALL"
                  ? "No purchase orders matched your search or status filter."
                  : "No purchase orders recorded yet. Click 'Create Purchase Order' to begin."
              }
              actionLabel={searchQuery || statusFilter !== "ALL" ? "Clear Filters" : "Create Purchase Order"}
              onAction={() => {
                if (searchQuery || statusFilter !== "ALL") {
                  setSearchQuery("");
                  setStatusFilter("ALL");
                } else {
                  handleOpenCreateModal();
                }
              }}
            />
          ) : (
            <>
              {/* Mobile View: Exact Suppliers/Orders-Matched PO Cards */}
              <div className="md:hidden space-y-2.5 p-2.5">
                {filteredPurchases.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((p) => {
                  const isReceived = p.status === "RECEIVED";
                  const isPartial = p.status === "PARTIALLY_RECEIVED";
                  const hasDue = p.balance_due > 0;
                  return (
                  <div
                    key={p.id}
                    className={`rounded-2xl border p-3.5 space-y-2.5 shadow-xs ${
                      isReceived
                        ? "border-emerald-300/90 dark:border-emerald-700/60 bg-gradient-to-b from-white to-emerald-50/75 dark:from-card dark:to-emerald-950/25"
                        : isPartial
                        ? "border-sky-300/90 dark:border-sky-700/60 bg-gradient-to-b from-white to-sky-50/75 dark:from-card dark:to-sky-950/25"
                        : "border-amber-300/90 dark:border-amber-700/60 bg-gradient-to-b from-white to-amber-50/75 dark:from-card dark:to-amber-950/25"
                    }`}
                  >
                    {/* Row 1: Solid Status Pill + PO# | Right-aligned Amount + Due/Paid */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide text-white ${
                            isReceived
                              ? "bg-gradient-to-r from-emerald-500 to-teal-500"
                              : isPartial
                              ? "bg-gradient-to-r from-sky-500 to-blue-600"
                              : "bg-gradient-to-r from-amber-500 to-orange-500"
                          }`}
                        >
                          {isReceived ? "RECEIVED" : isPartial ? "PARTIAL" : "PENDING"}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {p.po_number}
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-sm font-black text-slate-900 dark:text-white leading-none">
                          {formatCurrency(p.total_amount)}
                        </div>
                        <span
                          className={`text-[9px] font-black uppercase tracking-wider ${
                            hasDue ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                          }`}
                        >
                          {hasDue ? `DUE ${formatCurrency(p.balance_due)}` : "PAID"}
                        </span>
                      </div>
                    </div>

                    {/* Row 2: Supplier Name + Date */}
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                        {p.supplier_name || "Supplier"}
                      </h4>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                        {p.purchase_date}
                      </span>
                    </div>

                    {/* Row 3: Compact Item Pill Chips */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {p.items.map((i, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-800 dark:text-slate-200"
                        >
                          <span className="text-sky-600 dark:text-sky-400 font-black">
                            {i.quantity_received || 0}/{i.quantity_ordered}
                          </span>
                          <span className="truncate max-w-[160px]">{i.product_name || "Product"}</span>
                        </span>
                      ))}
                    </div>

                    {/* Row 4: Clean Action Bar */}
                    <div className="flex items-center gap-1.5 pt-1">
                      {(p.status === "ORDERED" || p.status === "PARTIALLY_RECEIVED") ? (
                        <Button
                          size="sm"
                          onClick={() => handleOpenReceiveModal(p)}
                          className="flex-1 h-9 text-xs gap-1 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black rounded-xl shadow-xs cursor-pointer"
                        >
                          <Boxes className="h-3.5 w-3.5" /> Receive
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenDetailsModal(p)}
                          className="flex-1 h-9 text-xs gap-1 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-sky-700 dark:text-sky-300 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" /> Details
                        </Button>
                      )}

                      {hasDue && (
                        <Button
                          size="sm"
                          onClick={() => handleOpenPaymentModal(p)}
                          className="h-9 px-3.5 text-xs gap-1 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-black rounded-xl shadow-xs cursor-pointer"
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Pay
                        </Button>
                      )}

                      {(p.status === "ORDERED" || p.status === "PARTIALLY_RECEIVED") && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenDetailsModal(p)}
                          className="h-9 px-3 text-xs gap-1 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  );
                })}
              </div>

              {/* Desktop View: Full Data Table */}
              <div className="hidden md:block overflow-x-auto relative">
                <table className="w-full text-left text-xs min-w-[850px]">
                <thead className="bg-muted/40 text-muted-foreground border-y border-border">
                  <tr>
                    <th className="py-3 px-4 font-semibold">PO / Invoice #</th>
                    <th className="py-3 px-4 font-semibold">Supplier Name</th>
                    <th className="py-3 px-4 font-semibold">Purchase Date</th>
                    <th className="py-3 px-4 font-semibold text-right">Items & Receipt</th>
                    <th className="py-3 px-4 font-semibold text-right">Total Invoiced</th>
                    <th className="py-3 px-4 font-semibold text-right">Paid</th>
                    <th className="py-3 px-4 font-semibold text-right">Balance Due</th>
                    <th className="py-3 px-4 font-semibold text-center">Stock Status</th>
                    <th className="py-3 px-4 font-semibold text-center">Payment</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredPurchases.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((p) => (
                    <tr key={p.id} className="hover:bg-muted/20 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-mono font-bold text-foreground block">
                          {p.po_number}
                        </span>
                        {p.invoice_number && (
                          <span className="text-[10px] text-muted-foreground block">
                            Inv: {p.invoice_number}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold text-foreground whitespace-nowrap">
                        {p.supplier_name || "Supplier"}
                      </td>
                      <td className="py-3 px-4 text-muted-foreground whitespace-nowrap">
                        {p.purchase_date}
                      </td>
                      <td className="py-3 px-4 text-right max-w-xs">
                        <div className="space-y-0.5">
                          {p.items.map((i, idx) => (
                            <div key={idx} className="text-foreground text-[11px] font-medium">
                              <span className="text-primary font-bold">
                                {i.quantity_received || 0}/{i.quantity_ordered}
                              </span>{" "}
                              <span className="truncate">{i.product_name || "Product"}</span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-foreground whitespace-nowrap">
                        {formatCurrency(p.total_amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatCurrency(p.amount_paid)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {formatCurrency(p.balance_due)}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {p.status === "RECEIVED" ? (
                          <Badge className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold py-0.5">
                            Stock Added (মজুত যুক্ত)
                          </Badge>
                        ) : p.status === "PARTIALLY_RECEIVED" ? (
                          <Badge className="bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 text-[10px] font-bold py-0.5">
                            Partial Receipt
                          </Badge>
                        ) : p.status === "ORDERED" ? (
                          <Badge
                            className="bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold py-0.5"
                          >
                            Pending Receipt (অপেক্ষমাণ)
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] py-0">
                            {p.status}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {p.payment_status === "PAID" ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] py-0 text-emerald-500 border-emerald-500/30 font-semibold"
                          >
                            Paid
                          </Badge>
                        ) : p.payment_status === "PARTIALLY_PAID" ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] py-0 text-amber-500 border-amber-500/30 font-semibold"
                          >
                            Partially Paid
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[10px] py-0 text-rose-500 border-rose-500/30 font-semibold"
                          >
                            Unpaid
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenDetailsModal(p)}
                          className="h-7 px-2 text-[11px] gap-1"
                          title="View purchase details and payment history"
                        >
                          <Eye className="h-3 w-3" />
                          Details
                        </Button>

                        {(p.status === "ORDERED" || p.status === "PARTIALLY_RECEIVED") && (
                          <Button
                            size="sm"
                            onClick={() => handleOpenReceiveModal(p)}
                            className="h-7 px-2 text-[11px] gap-1 bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                            title="Receive goods into warehouse inventory"
                          >
                            <Boxes className="h-3 w-3" />
                            Receive Goods
                          </Button>
                        )}

                        {(p.status === "ORDERED" || p.status === "DRAFT") &&
                          Number(p.amount_paid || 0) === 0 && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setPurchaseToCancel(p)}
                              className="h-7 px-2 text-[11px] gap-1 border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              title="Cancel this unreceived purchase order"
                            >
                              <Trash2 className="h-3 w-3" />
                              Cancel
                            </Button>
                          )}

                        {p.balance_due > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenPaymentModal(p)}
                            className="h-7 px-2 text-[11px] gap-1 text-primary border-primary/30 hover:bg-primary/10"
                            title="Record supplier payment"
                          >
                            <CreditCard className="h-3 w-3" />
                            Pay
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              {filteredPurchases.length > PAGE_SIZE && (
                <div className="px-4 py-2 border-t border-border/60">
                  <Pagination
                    currentPage={currentPage}
                    totalPages={Math.max(1, Math.ceil(filteredPurchases.length / PAGE_SIZE))}
                    totalItems={filteredPurchases.length}
                    pageSize={PAGE_SIZE}
                    onPageChange={setCurrentPage}
                  />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------------ */}
      {/* MODAL 1: Create Purchase Order Dialog                              */}
      {/* ------------------------------------------------------------------ */}
      <Dialog
        isOpen={isCreateModalOpen}
        onClose={() => !isSubmittingPO && setIsCreateModalOpen(false)}
        className="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-primary" />
              Create Supplier Purchase Order
            </h3>
          </div>

          <form onSubmit={handleSubmitCreatePO} noValidate className="space-y-4">
            {/* Header Form Elements */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Select Supplier *
                </label>
                <select
                  value={selectedSupplierId}
                  onChange={(e) => {
                    setSelectedSupplierId(e.target.value);
                    if (e.target.value) setPoErrors((p) => ({ ...p, supplier: undefined }));
                  }}
                  aria-invalid={Boolean(poErrors.supplier)}
                  className={`w-full rounded-lg border bg-background p-2 text-xs text-foreground focus:outline-hidden focus:ring-1 ${
                    poErrors.supplier
                      ? "border-red-500 ring-1 ring-red-500/30 bg-red-50/40 dark:bg-red-950/20 focus:ring-red-500"
                      : "border-border focus:ring-primary"
                  }`}
                >
                  <option value="">-- Choose Supplier --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.contact_person})
                    </option>
                  ))}
                </select>
                {poErrors.supplier && (
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {poErrors.supplier}
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Purchase Date *
                </label>
                <Input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => {
                    setPurchaseDate(e.target.value);
                    if (e.target.value) setPoErrors((p) => ({ ...p, purchaseDate: undefined }));
                  }}
                  error={poErrors.purchaseDate}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Expected Delivery Date
                </label>
                <Input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  PO Number
                </label>
                <Input
                  value={poNumber}
                  onChange={(e) => setPoNumber(e.target.value)}
                  placeholder="PO-YYYYMMDD-XXXX"
                  className="text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Supplier Invoice / Ref #
                </label>
                <Input
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="e.g. INV-98214"
                  className="text-xs"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Procurement Notes
                </label>
                <Input
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="e.g. Batch purity certification required"
                  className="text-xs"
                />
              </div>
            </div>

            {/* Line Items Section (Mobile-First Color-Coded Cards) */}
            <div className="space-y-3 pt-3 border-t border-sky-200/80 dark:border-slate-700">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
                    <span className="h-6 w-6 rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0">
                      <Package className="h-3.5 w-3.5" />
                    </span>
                    <span>Products ({createItemRows.length})</span>
                  </h4>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                    Tap any card below to change product, qty or rate.
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddCreateRow}
                  className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-black text-xs shadow-sm gap-1 shrink-0 whitespace-nowrap cursor-pointer active:scale-95 transition-all"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[3]" />
                  Add Product
                </Button>
              </div>

              {/* Colorful Stacked Product Cards — Zero Truncation */}
              <div className="space-y-2.5">
                {createItemRows.map((row, idx) => {
                  const lineSubtotal = row.quantity_ordered * row.unit_cost;
                  const lineTax = (lineSubtotal * row.gst_rate) / 100;
                  const lineTotal = lineSubtotal + lineTax;
                  const selectedProd = products.find((p) => p.id === row.product_id);

                  const cardThemes = [
                    {
                      wrap: "border-2 border-sky-400 dark:border-sky-600 bg-sky-100/80 dark:bg-sky-950/45",
                      header: "bg-gradient-to-r from-sky-500 to-blue-600 text-white",
                      plusBtn: "bg-sky-600 hover:bg-sky-700 text-white",
                      label: "text-sky-900 dark:text-sky-200",
                      totalBox: "bg-gradient-to-r from-sky-600 to-blue-700 text-white",
                      selectBorder: "border-sky-400 dark:border-sky-600 focus:ring-sky-500",
                    },
                    {
                      wrap: "border-2 border-indigo-400 dark:border-indigo-600 bg-indigo-100/80 dark:bg-indigo-950/45",
                      header: "bg-gradient-to-r from-indigo-500 to-purple-600 text-white",
                      plusBtn: "bg-indigo-600 hover:bg-indigo-700 text-white",
                      label: "text-indigo-900 dark:text-indigo-200",
                      totalBox: "bg-gradient-to-r from-indigo-600 to-purple-700 text-white",
                      selectBorder: "border-indigo-400 dark:border-indigo-600 focus:ring-indigo-500",
                    },
                    {
                      wrap: "border-2 border-emerald-400 dark:border-emerald-600 bg-emerald-100/80 dark:bg-emerald-950/45",
                      header: "bg-gradient-to-r from-emerald-500 to-teal-600 text-white",
                      plusBtn: "bg-emerald-600 hover:bg-emerald-700 text-white",
                      label: "text-emerald-900 dark:text-emerald-200",
                      totalBox: "bg-gradient-to-r from-emerald-600 to-teal-700 text-white",
                      selectBorder: "border-emerald-400 dark:border-emerald-600 focus:ring-emerald-500",
                    },
                    {
                      wrap: "border-2 border-amber-400 dark:border-amber-600 bg-amber-100/80 dark:bg-amber-950/45",
                      header: "bg-gradient-to-r from-amber-500 to-orange-500 text-white",
                      plusBtn: "bg-amber-600 hover:bg-amber-700 text-white",
                      label: "text-amber-900 dark:text-amber-200",
                      totalBox: "bg-gradient-to-r from-amber-600 to-orange-600 text-white",
                      selectBorder: "border-amber-400 dark:border-amber-600 focus:ring-amber-500",
                    },
                  ];
                  const theme = cardThemes[idx % cardThemes.length];

                  return (
                    <div
                      key={idx}
                      className={`rounded-2xl overflow-hidden shadow-md transition-all ${theme.wrap}`}
                    >
                      {/* Vibrant Color-Coded Card Header Bar */}
                      <div className={`px-3 py-2 flex items-center justify-between gap-2 ${theme.header}`}>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="inline-flex items-center justify-center h-5 min-w-[26px] px-1.5 rounded-md bg-white/25 text-white text-[10px] font-black shrink-0">
                            #{idx + 1}
                          </span>
                          {selectedProd?.sku && (
                            <span className="px-2 py-0.5 rounded-md bg-white/20 text-white text-[10px] font-mono font-bold truncate">
                              {selectedProd.sku}
                            </span>
                          )}
                          {selectedProd?.is_reusable_jar && (
                            <span className="px-2 py-0.5 rounded-md bg-white text-sky-700 text-[10px] font-black shrink-0">
                              20L Jar
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveCreateRow(idx)}
                          disabled={createItemRows.length <= 1}
                          className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                            createItemRows.length <= 1
                              ? "bg-white/10 text-white/40 cursor-not-allowed"
                              : "bg-white/20 hover:bg-rose-500 text-white cursor-pointer"
                          }`}
                          title="Remove item"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Card Body */}
                      <div className="p-3 space-y-2.5">
                        <select
                          value={row.product_id}
                          onChange={(e) => handleCreateRowProductChange(idx, e.target.value)}
                          className={`w-full h-11 rounded-xl border-2 bg-white dark:bg-[#111827] px-3 text-sm font-black text-slate-900 dark:text-white shadow-xs focus:outline-none focus:ring-2 ${theme.selectBorder}`}
                        >
                          {products.map((p) => {
                            const isPickedElsewhere = createItemRows.some(
                              (r, rIdx) => rIdx !== idx && r.product_id === p.id
                            );
                            return (
                              <option key={p.id} value={p.id} disabled={isPickedElsewhere}>
                                {p.name} {p.is_reusable_jar ? "• [20L Jar]" : ""} ({p.sku})
                              </option>
                            );
                          })}
                        </select>

                        {/* Row 2: Quantity Stepper + Unit Cost + Highlighted Line Total */}
                        <div className="grid grid-cols-12 gap-2 items-end">
                          {/* Quantity */}
                          <div className="col-span-5 space-y-1">
                            <label className={`text-[10px] font-black uppercase tracking-wider block ${theme.label}`}>
                              Quantity (সংখ্যা)
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setCreateItemRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, quantity_ordered: Math.max(1, r.quantity_ordered - 1) }
                                        : r
                                    )
                                  )
                                }
                                className="h-10 w-9 rounded-xl bg-white dark:bg-slate-800 border-2 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white font-black text-base flex items-center justify-center shrink-0 cursor-pointer active:scale-95"
                              >
                                −
                              </button>
                              <Input
                                type="number"
                                min={1}
                                step={1}
                                value={row.quantity_ordered}
                                onChange={(e) => {
                                  const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                  setCreateItemRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, quantity_ordered: val } : r))
                                  );
                                }}
                                className="h-10 px-1 text-sm font-black text-center flex-1 min-w-0 bg-white dark:bg-[#111827]"
                                required
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setCreateItemRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx
                                        ? { ...r, quantity_ordered: r.quantity_ordered + 1 }
                                        : r
                                    )
                                  )
                                }
                                className={`h-10 w-9 rounded-xl font-black text-base flex items-center justify-center shrink-0 cursor-pointer active:scale-95 ${theme.plusBtn}`}
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Unit Cost */}
                          <div className="col-span-4 space-y-1">
                            <label className={`text-[10px] font-black uppercase tracking-wider block ${theme.label}`}>
                              Rate (₹)
                            </label>
                            <div className="relative">
                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-slate-500">
                                ₹
                              </span>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                value={row.unit_cost}
                                onChange={(e) => {
                                  const val = Math.max(0, parseFloat(e.target.value) || 0);
                                  setCreateItemRows((prev) =>
                                    prev.map((r, i) => (i === idx ? { ...r, unit_cost: val } : r))
                                  );
                                }}
                                className="h-10 pl-6 pr-2 text-sm font-black text-right bg-white dark:bg-[#111827]"
                                required
                              />
                            </div>
                          </div>

                          {/* Line Total Pill */}
                          <div className="col-span-3 space-y-1">
                            <label className={`text-[10px] font-black uppercase tracking-wider block text-right ${theme.label}`}>
                              Total
                            </label>
                            <div
                              className={`h-10 rounded-xl px-1.5 flex items-center justify-center font-black text-xs sm:text-sm tabular-nums shadow-sm ${theme.totalBox}`}
                            >
                              <span className="truncate">{formatCurrency(lineTotal)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Financial Totals Card (Orders-Matched Sky -> Blue -> Indigo) */}
            <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 shadow-md space-y-1.5">
              <div className="flex items-center justify-between text-xs text-sky-100 font-semibold">
                <span>Total Units Ordered:</span>
                <span className="font-black text-white">{createSummary.totalUnits} units</span>
              </div>
              {createSummary.taxTotal > 0 && (
                <div className="flex items-center justify-between text-xs text-sky-100 font-semibold">
                  <span>GST / Tax:</span>
                  <span className="font-black text-white">
                    {formatCurrency(createSummary.taxTotal)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between pt-1.5 border-t border-white/25">
                <span className="text-xs sm:text-sm font-black uppercase tracking-wide">
                  Grand Total (Payable)
                </span>
                <span className="text-lg sm:text-xl font-black tabular-nums">
                  {formatCurrency(createSummary.totalAmount)}
                </span>
              </div>
            </div>

            {/* Direct Inventory Stock Linkage Checkbox */}
            <label className="flex items-start gap-2.5 cursor-pointer p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-bold text-emerald-800 dark:text-emerald-300 transition-all hover:bg-emerald-500/15">
              <input
                type="checkbox"
                checked={autoReceiveStock}
                onChange={(e) => setAutoReceiveStock(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
              />
              <div className="flex flex-col">
                <span className="font-bold">Add Directly to Warehouse Stock (সরাসরি গুদামে মাল জমা নিন)</span>
                <span className="text-[11px] font-normal text-emerald-700/90 dark:text-emerald-400/90 mt-0.5">
                  Purchased items (jars or packaged bottles) will immediately update available inventory without secondary receiving steps.
                </span>
              </div>
            </label>

            {/* Mark Paid Now Toggle */}
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border-2 border-sky-300/80 dark:border-sky-700/60 p-3 space-y-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs font-black text-sky-900 dark:text-sky-200">
                <input
                  type="checkbox"
                  checked={markPaidNow}
                  onChange={(e) => setMarkPaidNow(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                />
                <div className="flex flex-col">
                  <span>Paid Now (টাকা এখনই পরিশোধ করা হয়েছে)</span>
                  <span className="text-[11px] font-medium text-sky-800/80 dark:text-sky-300/80 mt-0.5">
                    Check this to record {formatCurrency(createSummary.totalAmount)} as paid immediately — it will NOT show as due for this supplier.
                  </span>
                </div>
              </label>

              {markPaidNow && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-blue-900 dark:text-sky-200 block">
                      Payment Method
                    </label>
                    <select
                      value={paidNowMethod}
                      onChange={(e) => setPaidNowMethod(e.target.value as "CASH" | "UPI" | "BANK_TRANSFER")}
                      className="w-full h-10 rounded-xl border-2 border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-bold"
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase text-blue-900 dark:text-sky-200 block">
                      Reference / UTR (Optional)
                    </label>
                    <Input
                      value={paidNowRef}
                      onChange={(e) => setPaidNowRef(e.target.value)}
                      placeholder="e.g. UPI-12345"
                      className="h-10 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateModalOpen(false)}
                disabled={isSubmittingPO}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmittingPO}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
              >
                {isSubmittingPO ? "Submitting..." : "Place Purchase Order"}
              </Button>
            </div>
          </form>
        </div>
      </Dialog>

      {/* ------------------------------------------------------------------ */}
      {/* MODAL 2: Receive Goods Dialog                                      */}
      {/* ------------------------------------------------------------------ */}
      <Dialog
        isOpen={isReceiveModalOpen}
        onClose={() => !isSubmittingReceipt && setIsReceiveModalOpen(false)}
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <Boxes className="h-5 w-5 text-blue-600" />
              Warehouse Goods Receipt & Inventory Inward
            </h3>
          </div>

          {purchaseToReceive && (
            <form onSubmit={handleSubmitReceipt} className="space-y-4">
              <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-3 text-xs space-y-1">
                <div className="flex items-center justify-between text-foreground">
                  <span>
                    PO: <strong className="font-mono">{purchaseToReceive.po_number}</strong>
                  </span>
                  <span>
                    Supplier: <strong>{purchaseToReceive.supplier_name}</strong>
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed pt-1 border-t border-blue-500/10">
                  Inventory on hand is incremented <strong>only for the quantities confirmed below</strong>.
                  Incremental Accounts Payable liability will be posted for received goods.
                </p>
              </div>

              {/* Receipt Table */}
              <div className="border border-border rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-2 px-3 font-semibold w-5/12">Product</th>
                      <th className="py-2 px-2 font-semibold text-center w-2/12">Ordered</th>
                      <th className="py-2 px-2 font-semibold text-center w-2/12">Received</th>
                      <th className="py-2 px-2 font-semibold text-center w-3/12">Receive Now</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {receiveRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-muted/10">
                        <td className="p-2 font-medium text-foreground">
                          {row.product_name}
                        </td>
                        <td className="p-2 text-center text-muted-foreground">
                          {row.quantity_ordered}
                        </td>
                        <td className="p-2 text-center text-emerald-600 dark:text-emerald-400 font-semibold">
                          {row.quantity_already_received}
                        </td>
                        <td className="p-2 text-center">
                          <Input
                            type="number"
                            min={0}
                            max={row.quantity_outstanding}
                            step={1}
                            value={row.quantity_to_receive}
                            onChange={(e) => {
                              const val = Math.min(
                                row.quantity_outstanding,
                                Math.max(0, parseInt(e.target.value, 10) || 0)
                              );
                              setReceiveRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, quantity_to_receive: val } : r
                                )
                              );
                            }}
                            className="h-8 text-xs text-center w-24 mx-auto font-bold text-primary"
                          />
                          <span className="text-[10px] text-muted-foreground block mt-0.5">
                            Max: {row.quantity_outstanding} left
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between text-xs pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setReceiveRows((prev) =>
                      prev.map((r) => ({ ...r, quantity_to_receive: r.quantity_outstanding }))
                    );
                  }}
                  className="text-xs"
                >
                  Receive All Outstanding
                </Button>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsReceiveModalOpen(false)}
                    disabled={isSubmittingReceipt}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSubmittingReceipt}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                  >
                    {isSubmittingReceipt ? "Receiving..." : "Confirm Goods Receipt"}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      </Dialog>

      {/* ------------------------------------------------------------------ */}
      {/* MODAL 3: Pay Supplier Dialog                                       */}
      {/* ------------------------------------------------------------------ */}
      <Dialog
        isOpen={isPaymentModalOpen}
        onClose={() => !isSubmittingPayment && setIsPaymentModalOpen(false)}
        className="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-emerald-600" />
              Record Supplier Payment
            </h3>
          </div>

          {purchaseToPay && (
            <form onSubmit={handleSubmitPayment} noValidate className="space-y-3">
              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-3 text-xs space-y-1">
                <div className="flex justify-between text-foreground">
                  <span>Vendor:</span>
                  <strong>{purchaseToPay.supplier_name}</strong>
                </div>
                <div className="flex justify-between text-foreground">
                  <span>PO Number:</span>
                  <strong className="font-mono">{purchaseToPay.po_number}</strong>
                </div>
                <div className="flex justify-between text-foreground pt-1 border-t border-emerald-500/10">
                  <span>Outstanding Balance Due:</span>
                  <strong className="text-rose-600 dark:text-rose-400">
                    {formatCurrency(purchaseToPay.balance_due)}
                  </strong>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Payment Method *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as "BANK_TRANSFER" | "UPI" | "CASH")
                  }
                  required
                  className="w-full rounded-lg border border-border bg-background p-2 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                >
                  <option value="BANK_TRANSFER">Bank Transfer (NEFT / RTGS / IMPS)</option>
                  <option value="UPI">UPI / Digital Payment</option>
                  <option value="CASH">Cash Payment</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Payment Amount (₹) *
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min={1}
                  max={purchaseToPay.balance_due}
                  value={paymentAmount}
                  onChange={(e) => {
                    setPaymentAmount(e.target.value);
                    if (payErrors.amount) setPayErrors((p) => ({ ...p, amount: undefined }));
                  }}
                  error={payErrors.amount}
                  className="text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    Payment Date *
                  </label>
                  <Input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => {
                      setPaymentDate(e.target.value);
                      if (e.target.value) setPayErrors((p) => ({ ...p, date: undefined }));
                    }}
                    error={payErrors.date}
                    className="text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    UTR / Ref Number
                  </label>
                  <Input
                    placeholder="e.g. UTR-9823412"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Payment Notes
                </label>
                <Input
                  placeholder="e.g. Advance payment for batch delivery"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsPaymentModalOpen(false)}
                  disabled={isSubmittingPayment}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmittingPayment}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  {isSubmittingPayment ? "Posting..." : "Post Payment & Reduce Payable"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Dialog>

      {/* ------------------------------------------------------------------ */}
      {/* MODAL 4: Purchase Details & Payment History Dialog                 */}
      {/* ------------------------------------------------------------------ */}
      <Dialog
        isOpen={isDetailsModalOpen}
        onClose={() => setIsDetailsModalOpen(false)}
        className="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h3 className="font-bold text-base text-foreground flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              Purchase Order Details: {activePurchaseDetails?.po_number}
            </h3>
          </div>

          {activePurchaseDetails && (
            <div className="space-y-4 text-xs">
              {/* Header Details */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-muted/30 border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Supplier:</span>
                  <strong className="text-foreground">{activePurchaseDetails.supplier_name}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Purchase Date:</span>
                  <strong className="text-foreground">{activePurchaseDetails.purchase_date}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Stock Status:</span>
                  <Badge variant="outline" className="text-[10px] py-0 mt-0.5">
                    {activePurchaseDetails.status}
                  </Badge>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Payment Status:</span>
                  <Badge
                    variant="outline"
                    className={`text-[10px] py-0 mt-0.5 ${
                      activePurchaseDetails.payment_status === "PAID"
                        ? "text-emerald-500 border-emerald-500/30"
                        : "text-rose-500 border-rose-500/30"
                    }`}
                  >
                    {activePurchaseDetails.payment_status}
                  </Badge>
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-1">
                <h4 className="font-bold text-foreground uppercase tracking-wider text-[11px]">
                  Ordered Line Items ({activePurchaseDetails.items.length})
                </h4>
                <div className="border border-border rounded-lg overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="p-2 font-semibold">Product</th>
                        <th className="p-2 font-semibold text-center">Ordered</th>
                        <th className="p-2 font-semibold text-center">Received</th>
                        <th className="p-2 font-semibold text-right">Unit Cost</th>
                        <th className="p-2 font-semibold text-right">GST Rate</th>
                        <th className="p-2 font-semibold text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {activePurchaseDetails.items.map((i, idx) => (
                        <tr key={idx}>
                          <td className="p-2 font-medium text-foreground">
                            {i.product_name || "Product"}
                          </td>
                          <td className="p-2 text-center text-foreground font-bold">
                            {i.quantity_ordered}
                          </td>
                          <td className="p-2 text-center text-emerald-600 font-bold">
                            {i.quantity_received || 0}
                          </td>
                          <td className="p-2 text-right text-muted-foreground">
                            {formatCurrency(i.unit_cost)}
                          </td>
                          <td className="p-2 text-right text-muted-foreground">
                            {i.gst_rate || i.tax_rate || 0}%
                          </td>
                          <td className="p-2 text-right font-extrabold text-foreground">
                            {formatCurrency(i.total_cost || i.total_amount || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Financial Summary */}
              <div className="rounded-lg bg-muted/40 border border-border p-3 space-y-1">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal:</span>
                  <span className="font-semibold text-foreground">
                    {formatCurrency(activePurchaseDetails.subtotal)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>GST / Tax:</span>
                  <span className="font-semibold text-foreground">
                    {formatCurrency(activePurchaseDetails.tax_total)}
                  </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Total Invoiced:</span>
                  <span className="font-bold text-foreground">
                    {formatCurrency(activePurchaseDetails.total_amount)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Amount Settled:</span>
                  <span className="font-bold">{formatCurrency(activePurchaseDetails.amount_paid)}</span>
                </div>
                <div className="flex justify-between text-rose-600 dark:text-rose-400 font-extrabold pt-1 border-t border-border/60">
                  <span>Balance Due (A/P):</span>
                  <span>{formatCurrency(activePurchaseDetails.balance_due)}</span>
                </div>
              </div>

              {/* Payment History Section */}
              <div className="space-y-1 pt-1">
                <h4 className="font-bold text-foreground uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
                  Supplier Payment History
                </h4>
                {isLoadingPayments ? (
                  <p className="text-muted-foreground text-center py-2">Loading payments...</p>
                ) : purchasePayments.length === 0 ? (
                  <p className="text-muted-foreground italic text-center py-2 border border-dashed border-border rounded-lg">
                    No payments posted against this purchase order yet.
                  </p>
                ) : (
                  <div className="border border-border rounded-lg overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/50 text-muted-foreground border-b border-border">
                        <tr>
                          <th className="p-2 font-semibold">Payment #</th>
                          <th className="p-2 font-semibold">Date</th>
                          <th className="p-2 font-semibold">Method</th>
                          <th className="p-2 font-semibold">Reference</th>
                          <th className="p-2 font-semibold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {purchasePayments.map((pmt) => (
                          <tr key={pmt.id}>
                            <td className="p-2 font-mono font-bold text-foreground">
                              {pmt.payment_number}
                            </td>
                            <td className="p-2 text-muted-foreground">{pmt.payment_date}</td>
                            <td className="p-2 text-muted-foreground">{pmt.payment_method}</td>
                            <td className="p-2 text-muted-foreground font-mono">
                              {pmt.reference_number || "—"}
                            </td>
                            <td className="p-2 text-right font-extrabold text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(pmt.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Details Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsDetailsModalOpen(false)}
                >
                  Close
                </Button>
                {(activePurchaseDetails.status === "ORDERED" ||
                  activePurchaseDetails.status === "PARTIALLY_RECEIVED") && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setIsDetailsModalOpen(false);
                      handleOpenReceiveModal(activePurchaseDetails);
                    }}
                    className="bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                  >
                    Receive Goods
                  </Button>
                )}
                {activePurchaseDetails.balance_due > 0 && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setIsDetailsModalOpen(false);
                      handleOpenPaymentModal(activePurchaseDetails);
                    }}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                  >
                    Record Payment
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </Dialog>

      {/* Cancel Purchase Order Confirmation */}
      {purchaseToCancel && (
        <ConfirmDialog
          isOpen={Boolean(purchaseToCancel)}
          onClose={() => !isCancellingPurchase && setPurchaseToCancel(null)}
          onConfirm={handleCancelPurchase}
          title={`Cancel ${purchaseToCancel.po_number}?`}
          description="This marks the purchase order as CANCELLED. It only works while no goods have been received and no supplier payment has been recorded, so stock quantities and the financial ledger are untouched."
          confirmLabel="Cancel Purchase Order"
          cancelLabel="Keep Order"
          variant="destructive"
          isLoading={isCancellingPurchase}
        />
      )}
    </div>
  );
}
