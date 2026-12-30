"use client";

import * as React from "react";
import Link from "next/link";
import {
  Users,
  Search,
  Plus,
  Phone,
  MapPin,
  Building,
  DollarSign,
  Package,
  RefreshCw,
  Ban,
  Edit3,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Zap,
  Droplets,
  Calendar,
  CalendarDays,
  UserCheck,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { Pagination } from "@/components/ui/Pagination";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Dialog } from "@/components/ui/Dialog";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import {
  getCustomers,
  createCustomer,
  updateCustomer,
  toggleCustomerActive,
  deleteCustomer,
  getCustomerPayments,
  getCustomerInvoices,
  getCustomerJarMovements,
  recordDirectCustomerPayment,
  returnCustomerJars,
  updateCustomerSecurityDeposit,
  addCustomerOpeningDue,
} from "@/modules/customers/customer.service";
import { getISTDateString } from "@/lib/ist";
import { getOrders } from "@/modules/orders/order.service";
import { getWalkInDueOrders, WalkInDueOrderItem } from "@/modules/orders/walkin.service";
import { adjustCustomerJars } from "@/modules/jars/jar.service";
import { getProducts } from "@/modules/products/product.service";
import { ProductRecord } from "@/modules/products/product.schema";
import { getOperationalStaffList } from "@/modules/staff/staff.service";
import { StaffRecord } from "@/modules/staff/staff.schema";
import { EditOrderModal } from "@/components/orders/EditOrderModal";
import { ExistingNameHint, ExistingNameItem } from "@/components/forms/ExistingNameHint";
import {
  CustomerRecord,
  CustomerInput,
  CustomerUpdateInput,
  CustomerPaymentRecord,
  CustomerInvoiceRecord,
  CustomerJarMovementRecord,
} from "@/modules/customers/customer.schema";
import { OrderRecord } from "@/modules/orders/order.schema";
import { formatCurrency } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";

const CUSTOMERS_STORAGE_KEY = "aquatrack_customers_cache_v2";
const CUSTOMERS_CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL for zero-latency instant transitions
const CUSTOMER_TAB_CACHE_TTL_MS = 60 * 1000;

// Module-level cache for detail tabs so switching tabs/customers is instant.
const customerTabCache = new Map<string, { data: unknown; timestamp: number }>();
const customerTabInFlight = new Set<string>();

function invalidateCustomerTabCache(customerId: string) {
  for (const key of customerTabCache.keys()) {
    if (key.startsWith(`${customerId}:`)) {
      customerTabCache.delete(key);
    }
  }
}

// Module-level client cache for instant zero-latency customer navigation
let cachedCustomersState: {
  key: string;
  items: CustomerRecord[];
  total: number;
  totalPages: number;
  timestamp: number;
} | null = null;

function getInitialCustomersData() {
  if (cachedCustomersState && cachedCustomersState.items.length > 0) {
    return cachedCustomersState;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(CUSTOMERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
          cachedCustomersState = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }
  return { key: "", items: [], total: 0, totalPages: 1 };
}

export default function CustomersPage() {
  const { addToast } = useToast();
  const initialData = React.useMemo(() => getInitialCustomersData(), []);

  // Directory Data with instant cache initialization
  const [customers, setCustomers] = React.useState<CustomerRecord[]>(() => {
    return initialData.items || [];
  });
  const [walkInCustomer, setWalkInCustomer] = React.useState<CustomerRecord | null>(null);
  const [walkInDueOrders, setWalkInDueOrders] = React.useState<WalkInDueOrderItem[]>([]);
  const [selectedCustomer, setSelectedCustomer] = React.useState<CustomerRecord | null>(() => {
    return initialData.items?.[0] || null;
  });
  const [isLoading, setIsLoading] = React.useState<boolean>(() => initialData.items.length === 0);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const customersInFlightRef = React.useRef<string | null>(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = React.useState("");
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 150);
  const [typeFilter, setTypeFilter] = React.useState<"ALL" | "B2C" | "B2B">("ALL");
  const [statusFilter, setStatusFilter] = React.useState<"ALL" | "ACTIVE" | "INACTIVE">("ACTIVE");
  const [hasBalanceFilter, setHasBalanceFilter] = React.useState(false);
  const [mobileView, setMobileView] = React.useState<"list" | "detail">("list");
  const [page, setPage] = React.useState(1);
  const [totalPages, setTotalPages] = React.useState(() => initialData.totalPages || 1);
  const [totalCount, setTotalCount] = React.useState(() => initialData.total || 0);

  // Tabs in Details Panel
  const [activeTab, setActiveTab] = React.useState<"orders" | "payments" | "jars" | "invoices">("orders");
  const [isTabLoading, setIsTabLoading] = React.useState(false);
  const [customerOrders, setCustomerOrders] = React.useState<OrderRecord[]>([]);
  const [customerPayments, setCustomerPayments] = React.useState<CustomerPaymentRecord[]>([]);
  const [customerInvoices, setCustomerInvoices] = React.useState<CustomerInvoiceRecord[]>([]);
  const [customerJarMovements, setCustomerJarMovements] = React.useState<CustomerJarMovementRecord[]>([]);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = React.useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = React.useState(false);
  const [isToggleActiveOpen, setIsToggleActiveOpen] = React.useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = React.useState(false);

  // Jar Security Deposit Modal (independent refundable deposit held)
  const [isDepositModalOpen, setIsDepositModalOpen] = React.useState(false);
  const [depositMode, setDepositMode] = React.useState<"ADD" | "REFUND" | "SET">("ADD");
  const [depositAmountInput, setDepositAmountInput] = React.useState("150");
  const [isSavingDeposit, setIsSavingDeposit] = React.useState(false);

  // Inline Customer Jar Adjust Modal (Add / Subtract / Set jars directly from Card or Khata)
  const [jarAdjustCustomer, setJarAdjustCustomer] = React.useState<CustomerRecord | null>(null);
  const [jarAdjustMode, setJarAdjustMode] = React.useState<"ADD" | "SUBTRACT" | "SET">("ADD");
  const [jarAdjustQty, setJarAdjustQty] = React.useState("1");
  const [jarAdjustNotes, setJarAdjustNotes] = React.useState("");
  const [isSavingJarAdjust, setIsSavingJarAdjust] = React.useState(false);

  // Add Previous / Opening Due Modal (adds UNPAID OPEN-* invoice + audit_logs entry)
  const [openingDueCustomer, setOpeningDueCustomer] = React.useState<CustomerRecord | null>(null);
  const [openingDueAmount, setOpeningDueAmount] = React.useState("");
  const [openingDueDate, setOpeningDueDate] = React.useState(() => getISTDateString());
  const [openingDueNotes, setOpeningDueNotes] = React.useState("");
  const [isSavingOpeningDue, setIsSavingOpeningDue] = React.useState(false);

  useSubmitLoadingSync(isSavingOpeningDue, "Adding Previous Due...", "আগের বাকি যোগ হচ্ছে...");

  const openOpeningDueModal = (cust: CustomerRecord) => {
    setOpeningDueCustomer(cust);
    setOpeningDueAmount("");
    setOpeningDueDate(getISTDateString());
    setOpeningDueNotes("");
  };

  const handleSaveOpeningDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openingDueCustomer) return;
    const amt = Math.round((Number(openingDueAmount) || 0) * 100) / 100;
    if (amt <= 0) {
      addToast({ type: "error", title: "Invalid Amount", message: "Please enter a valid due amount." });
      return;
    }
    setIsSavingOpeningDue(true);
    try {
      const res = await addCustomerOpeningDue({
        customer_id: openingDueCustomer.id,
        amount: amt,
        due_date: openingDueDate,
        notes: openingDueNotes.trim() || undefined,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Failed", message: res.error || "Could not add opening due." });
        return;
      }
      addToast({
        type: "success",
        title: "Previous Due Added (আগের বাকি যোগ হয়েছে)",
        message: `${formatCurrency(amt)} added (${res.data.invoiceNumber}). Balance: ${formatCurrency(res.data.previousBalance)} → ${formatCurrency(res.data.newBalance)}. Logged in Audit Trail.`,
      });
      const targetId = openingDueCustomer.id;
      setOpeningDueCustomer(null);
      customerTabCache.delete(`${targetId}:invoices`);
      await loadCustomers(page, true);
      if (selectedCustomer?.id === targetId) {
        await loadCustomerTabData(targetId, "invoices");
      }
    } finally {
      setIsSavingOpeningDue(false);
    }
  };

  useSubmitLoadingSync(isSavingJarAdjust, "Updating Customer Jars...", "কাস্টমারের জার আপডেট হচ্ছে...");

  const openJarAdjustModal = (cust: CustomerRecord, mode: "ADD" | "SUBTRACT" | "SET" = "ADD") => {
    setJarAdjustCustomer(cust);
    setJarAdjustMode(mode);
    setJarAdjustQty("1");
    setJarAdjustNotes("");
  };

  const handleSaveJarAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jarAdjustCustomer) return;
    const qty = Math.round(Number(jarAdjustQty));
    if (Number.isNaN(qty) || qty < 0 || (jarAdjustMode !== "SET" && qty <= 0)) {
      addToast({ type: "error", title: "Invalid Quantity", message: "Please enter a valid jar count." });
      return;
    }
    setIsSavingJarAdjust(true);
    try {
      const res = await adjustCustomerJars({
        customer_id: jarAdjustCustomer.id,
        mode: jarAdjustMode,
        quantity: qty,
        notes: jarAdjustNotes.trim() || undefined,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Jar Update Failed", message: res.error || "Could not update jars." });
        return;
      }
      addToast({
        type: "success",
        title: "Customer Jars Updated (জার আপডেট হয়েছে)",
        message: `${jarAdjustCustomer.contact_name}: ${res.data.previous_jars} → ${res.data.new_jars} jars. Logged in Jar History.`,
      });
      const targetId = jarAdjustCustomer.id;
      setJarAdjustCustomer(null);
      customerTabCache.delete(`${targetId}:jars`);
      await loadCustomers(page, true);
      if (selectedCustomer?.id === targetId) {
        await loadCustomerTabData(targetId, "jars");
      }
    } finally {
      setIsSavingJarAdjust(false);
    }
  };

  useSubmitLoadingSync(isSavingDeposit, "Updating Security Deposit...", "জারের জামানত আপডেট হচ্ছে...");

  const openDepositModal = (cust: CustomerRecord, mode: "ADD" | "REFUND" | "SET" = "ADD") => {
    setSelectedCustomer(cust);
    setDepositMode(mode);
    setDepositAmountInput(mode === "SET" ? String(cust.total_deposit_held || 0) : "150");
    setIsDepositModalOpen(true);
  };

  const handleSaveDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    const amt = Number(depositAmountInput) || 0;
    if (amt < 0 || (depositMode !== "SET" && amt <= 0)) {
      addToast({ type: "error", title: "Invalid Amount", message: "Please enter a valid security amount." });
      return;
    }
    setIsSavingDeposit(true);
    try {
      const res = await updateCustomerSecurityDeposit({
        customerId: selectedCustomer.id,
        mode: depositMode,
        amount: amt,
      });
      if (!res.success || !res.data) {
        addToast({ type: "error", title: "Update Failed", message: res.error || "Could not update security deposit." });
        return;
      }
      const updatedDep = res.data.newDeposit;
      setCustomers((prev) =>
        prev.map((c) => (c.id === selectedCustomer.id ? { ...c, total_deposit_held: updatedDep } : c))
      );
      setSelectedCustomer((prev) => (prev ? { ...prev, total_deposit_held: updatedDep } : prev));
      addToast({
        type: "success",
        title: "Security Deposit Updated (জামানত আপডেট হয়েছে)",
        message: `${selectedCustomer.contact_name}: ${formatCurrency(res.data.previousDeposit)} → ${formatCurrency(updatedDep)}.`,
      });
      setIsDepositModalOpen(false);
    } finally {
      setIsSavingDeposit(false);
    }
  };
  const createCustomerInFlightRef = React.useRef(false);

  // Customer Orders Filters
  const [orderFromDate, setOrderFromDate] = React.useState("");
  const [orderToDate, setOrderToDate] = React.useState("");
  const [orderStatusFilter, setOrderStatusFilter] = React.useState<"ALL" | "DELIVERED" | "PENDING" | "CANCELLED">("ALL");
  const [orderDatePreset, setOrderDatePreset] = React.useState<"ALL" | "TODAY" | "7DAYS" | "MONTH" | "CUSTOM">("ALL");
  const [orderPaymentFilter, setOrderPaymentFilter] = React.useState<"ALL" | "PAID" | "DUE">("ALL");

  // Add Customer Form States
  const [addCustomerType, setAddCustomerType] = React.useState<"B2C" | "B2B">("B2C");
  const [addContactName, setAddContactName] = React.useState("");
  const [addBusinessName, setAddBusinessName] = React.useState("");
  const [addPhone, setAddPhone] = React.useState("");
  const [addEmail, setAddEmail] = React.useState("");
  const [addAddress, setAddAddress] = React.useState("");
  const [addDeliveryInstructions, setAddDeliveryInstructions] = React.useState("");
  const [addGstin, setAddGstin] = React.useState("");
  const [addCreditLimit, setAddCreditLimit] = React.useState("5000");
  const [addMaxJarLimit, setAddMaxJarLimit] = React.useState("5");
  const [addPaymentTerms, setAddPaymentTerms] = React.useState("15");
  const [addNotes, setAddNotes] = React.useState("");
  const [existingCustomerHints, setExistingCustomerHints] = React.useState<ExistingNameItem[]>([]);
  const [isSearchingExistingCust, setIsSearchingExistingCust] = React.useState(false);

  // Live alphabetical lookup across ALL customers when typing in Add Customer modal
  const activeAddNameQuery = (addCustomerType === "B2B" ? addBusinessName : addContactName) || addContactName;
  React.useEffect(() => {
    if (!isAddModalOpen) {
      setExistingCustomerHints([]);
      return;
    }
    const q = activeAddNameQuery.trim();
    if (!q) {
      setExistingCustomerHints([]);
      return;
    }
    let cancelled = false;
    setIsSearchingExistingCust(true);
    const timer = setTimeout(() => {
      getCustomers({ search: q, status: "ALL", pageSize: 30 })
        .then((res) => {
          if (cancelled) return;
          if (res.success && res.data) {
            setExistingCustomerHints(
              res.data.items.map((c) => ({
                id: c.id,
                name: c.business_name || c.contact_name || "Customer",
                phone: c.phone || null,
                subtitle: c.address || null,
              }))
            );
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsSearchingExistingCust(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isAddModalOpen, activeAddNameQuery]);
  const [showAddAdvanced, setShowAddAdvanced] = React.useState(false);
  const [addFormErrors, setAddFormErrors] = React.useState<{
    businessName?: string;
    contactName?: string;
    phone?: string;
    address?: string;
  }>({});

  // Check URL query parameter to auto-open add customer modal
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("new") === "true") {
        setIsAddModalOpen(true);
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }, []);

  const applyQuickCustomerTemplate = (type: "B2C" | "B2B") => {
    if (type === "B2C") {
      setAddCustomerType("B2C");
      setAddContactName("Sunita Rao");
      setAddPhone("9845" + Math.floor(100000 + Math.random() * 900000));
      setAddAddress("Flat 302, Lake View Apts, 2nd Cross, Indira Nagar");
      setAddMaxJarLimit("5");
      setAddCreditLimit("1000");
      setAddPaymentTerms("0");
    } else {
      setAddCustomerType("B2B");
      setAddBusinessName("Apex Technologies Corp");
      setAddContactName("Manoj Sharma");
      setAddPhone("9880" + Math.floor(100000 + Math.random() * 900000));
      setAddAddress("Tower B, 4th Floor, Global IT Village");
      setAddGstin("29ABCDE1234F1Z5");
      setAddMaxJarLimit("30");
      setAddCreditLimit("15000");
      setAddPaymentTerms("30");
    }
    addToast({
      type: "success",
      title: "Fast Template Loaded",
      message: `${type === "B2C" ? "Residential" : "Corporate"} profile prefilled in 1 click!`,
    });
  };

  // Edit Customer Form States
  const [editContactName, setEditContactName] = React.useState("");
  const [editBusinessName, setEditBusinessName] = React.useState("");
  const [editPhone, setEditPhone] = React.useState("");
  const [editEmail, setEditEmail] = React.useState("");
  const [editAddress, setEditAddress] = React.useState("");
  const [editDeliveryInstructions, setEditDeliveryInstructions] = React.useState("");
  const [editGstin, setEditGstin] = React.useState("");
  const [editCreditLimit, setEditCreditLimit] = React.useState("0");
  const [editMaxJarLimit, setEditMaxJarLimit] = React.useState("5");
  const [editPaymentTerms, setEditPaymentTerms] = React.useState("0");
  const [editNotes, setEditNotes] = React.useState("");
  const [editFormErrors, setEditFormErrors] = React.useState<{
    businessName?: string;
    contactName?: string;
    phone?: string;
    address?: string;
  }>({});

  // Payment Form States
  const [paymentAmount, setPaymentAmount] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<"CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE">("UPI");
  const [paymentDate, setPaymentDate] = React.useState(() => new Date().toISOString().split("T")[0]);
  const [paymentReference, setPaymentReference] = React.useState("");
  const [paymentInvoiceId, setPaymentInvoiceId] = React.useState<string>("");
  const [paymentOrderId, setPaymentOrderId] = React.useState<string>("");
  const [paymentNotes, setPaymentNotes] = React.useState("");
  const [paymentFormErrors, setPaymentFormErrors] = React.useState<{
    amount?: string;
    date?: string;
  }>({});

  // Collect Returned Jars Modal States
  const [isReturnJarsOpen, setIsReturnJarsOpen] = React.useState(false);
  const [customerForReturn, setCustomerForReturn] = React.useState<CustomerRecord | null>(null);
  const [returnQty, setReturnQty] = React.useState<number>(1);
  const [returnNotes, setReturnNotes] = React.useState<string>("");
  const [isSubmittingReturn, setIsSubmittingReturn] = React.useState(false);
  const [orderToEdit, setOrderToEdit] = React.useState<OrderRecord | null>(null);
  const [catalogProducts, setCatalogProducts] = React.useState<ProductRecord[]>([]);
  const [staffOptions, setStaffOptions] = React.useState<StaffRecord[]>([]);

  const handleOpenEditOrder = async (ord: OrderRecord) => {
    if (catalogProducts.length === 0) {
      const [prodRes, staffRes] = await Promise.all([
        getProducts({ isActive: true, pageSize: 500 }),
        getOperationalStaffList(),
      ]);
      if (prodRes.success && prodRes.data) setCatalogProducts(prodRes.data.items || []);
      if (staffRes.success && staffRes.data) setStaffOptions(staffRes.data || []);
    }
    setOrderToEdit(ord);
  };

  useSubmitLoadingSync(isSubmitting, "Saving Customer Details...", "কাস্টমার তথ্য সংরক্ষণ হচ্ছে...");
  useSubmitLoadingSync(isSubmittingReturn, "Collecting Jars...", "জার ফেরত নেওয়া হচ্ছে...");

  const openCollectJarsModal = (customer: CustomerRecord) => {
    setCustomerForReturn(customer);
    const totalJars = (Number(customer.total_full_jars_holding || 0) + Number(customer.total_empty_jars_holding || 0));
    setReturnQty(totalJars > 0 ? (totalJars >= 2 ? 2 : 1) : 0);
    setReturnNotes("");
    setIsReturnJarsOpen(true);
  };

  const handleConfirmJarReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerForReturn) return;

    const totalJars = (Number(customerForReturn.total_full_jars_holding || 0) + Number(customerForReturn.total_empty_jars_holding || 0));
    if (returnQty <= 0) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: "Return quantity must be at least 1 jar.",
      });
      return;
    }

    if (returnQty > totalJars) {
      addToast({
        type: "error",
        title: "Exceeds Jars at House",
        message: `Customer only has ${totalJars} jars at house. Cannot collect ${returnQty} jars.`,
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
        title: "Jars Returned & Stock Updated (জার গুদামে জমা হয়েছে)",
        message: `${returnQty} jars collected from ${customerForReturn.contact_name}. Customer balance is now ${res.data.remaining_jars} jars. Stock updated in warehouse!`,
      });

      // Update in-memory customer and directory
      setSelectedCustomer((prev) => {
        if (!prev || prev.id !== customerForReturn.id) return prev;
        let remDeduct = returnQty;
        let newEmpty = prev.total_empty_jars_holding || 0;
        let newFull = prev.total_full_jars_holding || 0;
        if (newEmpty >= remDeduct) {
          newEmpty -= remDeduct;
        } else {
          remDeduct -= newEmpty;
          newEmpty = 0;
          newFull = Math.max(0, newFull - remDeduct);
        }
        return {
          ...prev,
          total_empty_jars_holding: newEmpty,
          total_full_jars_holding: newFull,
        };
      });

      setCustomers((prev) =>
        prev.map((c) => {
          if (c.id !== customerForReturn.id) return c;
          let remDeduct = returnQty;
          let newEmpty = c.total_empty_jars_holding || 0;
          let newFull = c.total_full_jars_holding || 0;
          if (newEmpty >= remDeduct) {
            newEmpty -= remDeduct;
          } else {
            remDeduct -= newEmpty;
            newEmpty = 0;
            newFull = Math.max(0, newFull - remDeduct);
          }
          return {
            ...c,
            total_empty_jars_holding: newEmpty,
            total_full_jars_holding: newFull,
          };
        })
      );

      setIsReturnJarsOpen(false);
      await loadCustomers(page, true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to return jars.";
      addToast({
        type: "error",
        title: "Jar Return Failed",
        message: msg,
      });
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  // Load Customers
  const loadCustomers = React.useCallback(async (targetPage = page, forceRefresh = false) => {
    const cacheKey = `${debouncedSearchQuery}-${typeFilter}-${statusFilter}-${hasBalanceFilter}-${targetPage}`;
    const now = Date.now();
    const hasFreshCache =
      !forceRefresh &&
      cachedCustomersState &&
      cachedCustomersState.key === cacheKey &&
      now - (cachedCustomersState.timestamp || 0) < CUSTOMERS_CACHE_TTL_MS;

    if (hasFreshCache) {
      return;
    }

    // Collapse duplicate calls (StrictMode / rapid filter changes).
    if (customersInFlightRef.current === cacheKey) {
      return;
    }
    customersInFlightRef.current = cacheKey;

    const hasMatchingCache = cachedCustomersState && cachedCustomersState.key === cacheKey;

    if (!hasMatchingCache) {
      setIsLoading(true);
    }
    try {
      const [res, walkInRes] = await Promise.all([
        getCustomers({
          search: debouncedSearchQuery.trim() || undefined,
          customerType: typeFilter === "ALL" ? undefined : typeFilter,
          status: statusFilter,
          hasOutstandingBalance: hasBalanceFilter ? true : undefined,
          page: targetPage,
          pageSize: 10,
        }),
        getWalkInDueOrders(),
      ]);

      if (walkInRes.success && walkInRes.data) {
        setWalkInCustomer(walkInRes.data.walkInCustomer);
        setWalkInDueOrders(walkInRes.data.orders);
      }

      if (res.success && res.data) {
        setCustomers(res.data.items);
        setTotalPages(res.data.totalPages || 1);
        setTotalCount(res.data.total || 0);

        const freshState = {
          key: cacheKey,
          items: res.data.items,
          total: res.data.total || 0,
          totalPages: res.data.totalPages || 1,
          timestamp: Date.now(),
        };
        cachedCustomersState = freshState;

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(CUSTOMERS_STORAGE_KEY, JSON.stringify(freshState));
          } catch {
            // Ignore quota errors
          }
        }

        // Keep current selected customer or pick first
        if (selectedCustomer) {
          const fresh = res.data.items.find((c) => c.id === selectedCustomer.id);
          if (fresh) {
            setSelectedCustomer(fresh);
          } else if (res.data.items.length > 0) {
            setSelectedCustomer(res.data.items[0]);
          } else {
            setSelectedCustomer(null);
          }
        } else if (res.data.items.length > 0) {
          setSelectedCustomer(res.data.items[0]);
        } else {
          setSelectedCustomer(null);
        }
      } else {
        setCustomers([]);
        setSelectedCustomer(null);
        if (res.error) {
          addToast({ type: "error", title: "Error Loading Customers", message: res.error });
        }
      }
    } catch {
      addToast({ type: "error", title: "Error", message: "Failed to connect to database." });
    } finally {
      if (customersInFlightRef.current === cacheKey) {
        customersInFlightRef.current = null;
      }
      setIsLoading(false);
    }
  }, [debouncedSearchQuery, typeFilter, statusFilter, hasBalanceFilter, page, selectedCustomer, addToast]);

  React.useEffect(() => {
    loadCustomers(1);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearchQuery, typeFilter, statusFilter, hasBalanceFilter]);

  // Load Tab Data for Selected Customer
  const loadCustomerTabData = React.useCallback(async (customerId: string, tab: string) => {
    const cacheKey = `${customerId}:${tab}`;
    const cached = customerTabCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < CUSTOMER_TAB_CACHE_TTL_MS) {
      if (tab === "orders") setCustomerOrders(cached.data as OrderRecord[]);
      else if (tab === "payments") setCustomerPayments(cached.data as CustomerPaymentRecord[]);
      else if (tab === "invoices") setCustomerInvoices(cached.data as CustomerInvoiceRecord[]);
      else if (tab === "jars") setCustomerJarMovements(cached.data as CustomerJarMovementRecord[]);
      return;
    }

    if (customerTabInFlight.has(cacheKey)) return;
    customerTabInFlight.add(cacheKey);
    setIsTabLoading(true);
    try {
      if (tab === "orders") {
        const res = await getOrders({ customerId, limit: 100 });
        if (res.success && res.data) {
          setCustomerOrders(res.data);
          customerTabCache.set(cacheKey, { data: res.data, timestamp: Date.now() });
        } else {
          setCustomerOrders([]);
        }
      } else if (tab === "payments") {
        const res = await getCustomerPayments(customerId);
        if (res.success && res.data) {
          setCustomerPayments(res.data);
          customerTabCache.set(cacheKey, { data: res.data, timestamp: Date.now() });
        } else {
          setCustomerPayments([]);
        }
      } else if (tab === "invoices") {
        const res = await getCustomerInvoices(customerId);
        if (res.success && res.data) {
          setCustomerInvoices(res.data);
          customerTabCache.set(cacheKey, { data: res.data, timestamp: Date.now() });
        } else {
          setCustomerInvoices([]);
        }
      } else if (tab === "jars") {
        const res = await getCustomerJarMovements(customerId);
        if (res.success && res.data) {
          setCustomerJarMovements(res.data);
          customerTabCache.set(cacheKey, { data: res.data, timestamp: Date.now() });
        } else {
          setCustomerJarMovements([]);
        }
      }
    } catch {
      // Tab load error handled gracefully
    } finally {
      customerTabInFlight.delete(cacheKey);
      setIsTabLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (selectedCustomer) {
      loadCustomerTabData(selectedCustomer.id, activeTab);
    }
  }, [selectedCustomer, activeTab, loadCustomerTabData]);

  // Handle Add Customer
  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();

    if (createCustomerInFlightRef.current) return;

    const errs: {
      businessName?: string;
      contactName?: string;
      phone?: string;
      address?: string;
    } = {};

    if (addCustomerType === "B2B" && !addBusinessName.trim()) {
      errs.businessName = "Company / Business name is required for B2B accounts.";
    }
    if (addPhone.trim().length > 0 && addPhone.trim().length < 6) {
      errs.phone = "Phone number must be at least 6 digits if provided.";
    }

    if (Object.keys(errs).length > 0) {
      setAddFormErrors(errs);
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errs)[0],
      });
      return;
    }
    setAddFormErrors({});

    setIsSubmitting(true);
    createCustomerInFlightRef.current = true;

    try {
      const input: CustomerInput = {
        customer_type: addCustomerType,
        contact_name: addContactName.trim(),
        business_name: addCustomerType === "B2B" ? addBusinessName.trim() : null,
        phone: addPhone.trim(),
        email: addEmail.trim() || null,
        address: addAddress.trim(),
        delivery_instructions: addDeliveryInstructions.trim() || null,
        gstin: addCustomerType === "B2B" && addGstin.trim() ? addGstin.trim().toUpperCase() : null,
        credit_limit: Number(addCreditLimit) || 0,
        max_jar_limit: Number(addMaxJarLimit) || 5,
        payment_terms_days: addCustomerType === "B2B" ? Number(addPaymentTerms) || 15 : 0,
        notes: addNotes.trim() || null,
      };

      const res = await createCustomer(input);

      if (res.success && res.data) {
        const createdCustomer = res.data;
        setCustomers((prev) => [createdCustomer, ...prev]);
        setSelectedCustomer(createdCustomer);
        if (cachedCustomersState) {
          cachedCustomersState.items = [createdCustomer, ...cachedCustomersState.items];
          cachedCustomersState.total += 1;
        }

        addToast({
          type: "success",
          title: "Customer Registered",
          message: `Registered ${createdCustomer.contact_name} successfully.`,
        });
        setIsAddModalOpen(false);
        // Reset form
        setAddContactName("");
        setAddBusinessName("");
        setAddPhone("");
        setAddEmail("");
        setAddAddress("");
        setAddDeliveryInstructions("");
        setAddGstin("");
        setAddNotes("");
        setAddFormErrors({});
        loadCustomers(1, true);
      } else {
        addToast({
          type: "error",
          title: "Registration Failed",
          message: res.error || "Could not register customer.",
        });
      }
    } catch {
      addToast({
        type: "error",
        title: "Registration Failed",
        message: "Network error. Please try again.",
      });
    } finally {
      setIsSubmitting(false);
      createCustomerInFlightRef.current = false;
    }
  };

  // Open Edit Modal
  const openEditModal = (cust: CustomerRecord) => {
    setEditContactName(cust.contact_name || "");
    setEditBusinessName(cust.business_name || "");
    setEditPhone(cust.phone || "");
    setEditEmail(cust.email || "");
    setEditAddress(cust.address || "");
    setEditDeliveryInstructions(cust.delivery_instructions || "");
    setEditGstin(cust.gstin || "");
    setEditCreditLimit(String(cust.credit_limit || 0));
    setEditMaxJarLimit(String(cust.max_jar_limit || 5));
    setEditPaymentTerms(String(cust.payment_terms_days || 0));
    setEditNotes(cust.notes || "");
    setEditFormErrors({});
    setIsEditModalOpen(true);
  };

  // Handle Edit Submit
  const handleUpdateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;

    const errs: {
      businessName?: string;
      contactName?: string;
      phone?: string;
      address?: string;
    } = {};

    if (selectedCustomer.customer_type === "B2B" && !editBusinessName.trim()) {
      errs.businessName = "Company / Business name is required for B2B accounts.";
    }
    if (!editContactName.trim() || editContactName.trim().length < 2) {
      errs.contactName = "Customer contact name must be at least 2 characters.";
    }
    const cleanPhone = (editPhone || "").trim();
    if (cleanPhone && cleanPhone.length < 6) {
      errs.phone = "Phone number must be at least 6 digits if provided.";
    }
    if (!editAddress.trim() || editAddress.trim().length < 3) {
      errs.address = "Delivery address must be at least 3 characters.";
    }

    if (Object.keys(errs).length > 0) {
      setEditFormErrors(errs);
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errs)[0],
      });
      return;
    }
    setEditFormErrors({});

    setIsSubmitting(true);
    const updatePayload: CustomerUpdateInput = {
      contact_name: (editContactName || "").trim(),
      business_name: selectedCustomer.customer_type === "B2B" ? (editBusinessName || "").trim() : null,
      phone: (editPhone || "").trim() || null,
      email: (editEmail || "").trim() || null,
      address: (editAddress || "").trim(),
      delivery_instructions: (editDeliveryInstructions || "").trim() || null,
      gstin: selectedCustomer.customer_type === "B2B" && (editGstin || "").trim() ? (editGstin || "").trim().toUpperCase() : null,
      credit_limit: Number(editCreditLimit) || 0,
      max_jar_limit: Number(editMaxJarLimit) || 5,
      payment_terms_days: Number(editPaymentTerms) || 0,
      notes: (editNotes || "").trim() || null,
    };

    const res = await updateCustomer(selectedCustomer.id, updatePayload);
    setIsSubmitting(false);

    if (res.success && res.data) {
      addToast({
        type: "success",
        title: "Customer Updated",
        message: `Updated profile for ${res.data.contact_name}.`,
      });
      setIsEditModalOpen(false);
      setSelectedCustomer(res.data);
      setCustomers((prev) => prev.map((c) => (c.id === res.data!.id ? res.data! : c)));
    } else {
      addToast({
        type: "error",
        title: "Update Failed",
        message: res.error || "Could not update customer.",
      });
    }
  };

  // Handle Toggle Active
  const handleToggleActive = async () => {
    if (!selectedCustomer) return;

    setIsSubmitting(true);
    const targetStatus = !selectedCustomer.is_active;
    const res = await toggleCustomerActive(selectedCustomer.id, targetStatus);
    setIsSubmitting(false);
    setIsToggleActiveOpen(false);

    if (res.success && res.data) {
      addToast({
        type: "success",
        title: targetStatus ? "Customer Activated" : "Customer Deactivated",
        message: `${res.data.contact_name} is now ${targetStatus ? "active" : "inactive"}. History preserved.`,
      });
      setSelectedCustomer(res.data);
      setCustomers((prev) => prev.map((c) => (c.id === res.data!.id ? res.data! : c)));
    } else {
      addToast({
        type: "error",
        title: "Status Update Failed",
        message: res.error || "Could not change status.",
      });
    }
  };

  // Handle Permanent Delete — archives instead when business history exists
  const handleDeleteCustomer = async () => {
    if (!selectedCustomer) return;

    setIsSubmitting(true);
    const targetId = selectedCustomer.id;
    const targetName = selectedCustomer.contact_name;
    const res = await deleteCustomer(targetId);
    setIsSubmitting(false);
    setIsDeleteOpen(false);

    if (res.success) {
      invalidateCustomerTabCache(targetId);
      setSelectedCustomer(null);
      setMobileView("list");
      addToast({
        type: "success",
        title: res.data?.deleted ? "Customer Deleted" : "Customer Archived",
        message: res.data?.deleted
          ? `${targetName} was permanently removed (no business history).`
          : `${targetName} has orders, invoices, or payments, so the account was deactivated instead to preserve financial history.`,
      });
      await loadCustomers(page, true);
    } else {
      addToast({
        type: "error",
        title: "Delete Failed",
        message: res.error || "Could not delete customer.",
      });
    }
  };

  // Open Direct Payment Modal — opens instantly, then hydrates invoices in the background.
  const openDirectPaymentModal = (
    cust: CustomerRecord,
    invoiceId?: string,
    invoiceBalance?: number,
    orderId?: string
  ) => {
    setSelectedCustomer(cust);
    setPaymentOrderId(orderId || "");

    if (invoiceId && invoiceBalance !== undefined) {
      setPaymentInvoiceId(invoiceId);
      setPaymentAmount(invoiceBalance > 0 ? String(invoiceBalance) : "");
    } else if (orderId && invoiceBalance !== undefined) {
      setPaymentInvoiceId("");
      setPaymentAmount(invoiceBalance > 0 ? String(invoiceBalance) : "");
    } else {
      setPaymentInvoiceId("");
      setPaymentAmount(cust.current_balance > 0 ? String(cust.current_balance) : "");
    }

    setPaymentMethod("UPI");
    setPaymentDate(new Date().toISOString().split("T")[0]);
    setPaymentReference("");
    setPaymentNotes("");
    setPaymentFormErrors({});
    setIsPaymentModalOpen(true);

    // Background refresh of the invoice dropdown; never blocks the modal.
    void getCustomerInvoices(cust.id).then((invRes) => {
      if (invRes.success && invRes.data) {
        setCustomerInvoices(invRes.data);
        customerTabCache.set(`${cust.id}:invoices`, {
          data: invRes.data,
          timestamp: Date.now(),
        });
      }
    });
  };

  // Handle Direct Payment Submit
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;

    const amt = parseFloat(paymentAmount);
    const errs: { amount?: string; date?: string } = {};
    if (!paymentAmount || isNaN(amt) || amt <= 0) {
      errs.amount = "Payment amount must be greater than zero.";
    }
    if (!paymentDate) {
      errs.date = "Collection date is required.";
    }
    if (Object.keys(errs).length > 0) {
      setPaymentFormErrors(errs);
      addToast({
        type: "error",
        title: "Invalid Payment Details",
        message: Object.values(errs)[0],
      });
      return;
    }
    setPaymentFormErrors({});

    setIsSubmitting(true);
    const res = await recordDirectCustomerPayment({
      customer_id: selectedCustomer.id,
      invoice_id: paymentInvoiceId || null,
      order_id: paymentOrderId || null,
      amount: amt,
      payment_method: paymentMethod,
      payment_date: paymentDate,
      reference_number: paymentReference.trim() || null,
      notes: paymentNotes.trim() || null,
    });
    setIsSubmitting(false);

    if (res.success && res.data) {
      addToast({
        type: "success",
        title: "Payment Recorded",
        message: `Recorded ${formatCurrency(amt)} via ${paymentMethod} (Ref: ${res.data.payment_number}).`,
      });
      setIsPaymentModalOpen(false);

      // Refresh customer list & active tab
      invalidateCustomerTabCache(selectedCustomer.id);
      await loadCustomers(page, true);
      loadCustomerTabData(selectedCustomer.id, activeTab);
    } else {
      addToast({
        type: "error",
        title: "Payment Failed",
        message: res.error || "Failed to record payment.",
      });
    }
  };

  if (isLoading && customers.length === 0) {
    return <LoadingState fullPage message="Loading Customers & Khata..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Uniform Orders-Matched Sky→Blue→Indigo Header */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white">
              Customers & Khata
            </h1>
            <Badge className="bg-white/20 text-white border border-white/25 text-[10px] font-bold">
              {totalCount} Customers
            </Badge>
          </div>
          <p className="text-[11px] sm:text-xs text-sky-100 mt-0.5">
            কাস্টমার ও খাতা • Jars at house, pending due & collections
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            onClick={() => {
              if (selectedCustomer) {
                openDirectPaymentModal(selectedCustomer);
              } else if (customers.length > 0) {
                openDirectPaymentModal(customers[0]);
              } else {
                setIsAddModalOpen(true);
              }
            }}
            className="gap-1.5 h-9 text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            <DollarSign className="h-4 w-4 stroke-[2.5]" />
            Receive Money
          </Button>

          <Button
            size="sm"
            onClick={() => setIsAddModalOpen(true)}
            className="gap-1.5 h-9 bg-white text-blue-700 hover:bg-sky-50 text-xs font-black shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4 stroke-[3]" />
            + New Customer
          </Button>
        </div>
      </div>

      {/* Compact 2-Row Colorful Filter Bar (half the height on mobile!) */}
      <div className="rounded-2xl border border-sky-200/90 dark:border-sky-700/50 bg-white dark:bg-card p-2.5 sm:p-3 shadow-xs space-y-2">
        {/* Row 1: Search + Due Only Pill */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-600 pointer-events-none" />
            <Input
              placeholder="Type 1-3 letters: name, phone, area..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-14 text-xs h-10 rounded-xl border-sky-200 dark:border-slate-700"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-6 px-2 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-700 dark:bg-slate-800 dark:text-sky-300 text-[10px] font-black cursor-pointer"
                aria-label="Clear search"
              >
                Clear
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setHasBalanceFilter(!hasBalanceFilter)}
            className={`shrink-0 h-10 px-3 rounded-xl text-[11px] font-black transition-all cursor-pointer active:scale-95 whitespace-nowrap border-2 ${
              hasBalanceFilter
                ? "bg-gradient-to-r from-rose-500 to-red-500 text-white border-rose-600 shadow-sm"
                : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-700/50"
            }`}
          >
            {hasBalanceFilter ? "✓ Due Only" : "Due Only"}
          </button>
        </div>

        {/* Row 2: Single Scrollable Pill Strip (Type + Status together) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {(
            [
              { id: "ALL", label: "All Types" },
              { id: "B2C", label: "Home" },
              { id: "B2B", label: "Shop" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
                typeFilter === t.id
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-sky-50 text-sky-800 border border-sky-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              }`}
            >
              {t.label}
            </button>
          ))}

          <span className="h-4 w-px bg-slate-300 dark:bg-slate-700 shrink-0 mx-0.5" />

          {(
            [
              { id: "ACTIVE", label: "Active" },
              { id: "INACTIVE", label: "Stopped" },
              { id: "ALL", label: "All" },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === s.id
                  ? s.id === "INACTIVE"
                    ? "bg-gradient-to-r from-rose-500 to-red-500 text-white shadow-xs"
                    : "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Two-Column Master-Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Customer Cards Directory */}
        <div className={`lg:col-span-5 space-y-3 ${mobileView === "detail" ? "hidden lg:block" : "block"}`}>
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-500 animate-ping" />
              <span className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                <Users className="h-4 w-4 text-sky-500" />
                Customer Cards Directory ({totalCount})
              </span>
            </div>
            <button
              onClick={() => loadCustomers(page, true)}
              className="text-xs font-bold text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 p-1 cursor-pointer"
              title="Refresh list"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[720px] overflow-y-auto pr-1">
            {/* One-Time Walk-In Due Orders (shown directly under Customers & Due) */}
            {(() => {
              const q = debouncedSearchQuery.trim().toLowerCase();
              const visibleWalkInDues = walkInDueOrders.filter((wo) => {
                if (typeFilter === "B2B") return false;
                if (statusFilter === "INACTIVE") return false;
                if (!q) return true;
                return (
                  wo.guest_name.toLowerCase().includes(q) ||
                  (wo.guest_phone || "").toLowerCase().includes(q) ||
                  wo.order_number.toLowerCase().includes(q) ||
                  "one-time".includes(q) ||
                  "walk-in".includes(q)
                );
              });

              const showWalkInSection = visibleWalkInDues.length > 0 && walkInCustomer;

              return (
                <>
                  {showWalkInSection && (
                    <div className="space-y-2 pb-1">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                          <Zap className="h-3.5 w-3.5" />
                          One-Time Order Dues ({visibleWalkInDues.length})
                        </span>
                        <span className="text-xs font-black text-rose-600 dark:text-rose-400">
                          Total Due: {formatCurrency(visibleWalkInDues.reduce((s, o) => s + o.balance_due, 0))}
                        </span>
                      </div>
                      {visibleWalkInDues.map((wo) => (
                        <div
                          key={wo.id}
                          className="rounded-2xl p-3.5 border-2 border-amber-400 dark:border-amber-600/80 bg-gradient-to-b from-amber-50 via-white to-rose-50/70 dark:from-amber-950/40 dark:via-slate-900 dark:to-rose-950/30 shadow-sm space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white">
                                  ONE-TIME
                                </span>
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-500 to-red-600 text-white">
                                  {wo.payment_status === "PARTIALLY_PAID" ? "Partial Due" : "Unpaid"}
                                </span>
                              </div>
                              <h3 className="text-base font-black text-slate-900 dark:text-white tracking-tight truncate mt-1">
                                {wo.guest_name}
                              </h3>
                              <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-0.5">
                                <span className="font-mono text-sky-700 dark:text-sky-300">{wo.order_number}</span>
                                <span>• {wo.delivery_date}</span>
                                {wo.guest_phone && (
                                  <span className="inline-flex items-center gap-0.5">
                                    <Phone className="h-3 w-3 text-emerald-600" />
                                    {wo.guest_phone}
                                  </span>
                                )}
                              </div>
                              {wo.clean_notes && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                                  {wo.clean_notes}
                                </p>
                              )}
                            </div>

                            <div className="text-right shrink-0 rounded-xl bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700 px-2.5 py-1.5">
                              <span className="text-[9px] font-black uppercase text-rose-700 dark:text-rose-300 block">
                                Due (বাকি)
                              </span>
                              <span className="text-sm font-black text-rose-700 dark:text-rose-300 tabular-nums">
                                {formatCurrency(wo.balance_due)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-0.5">
                            <Button
                              size="sm"
                              onClick={() => {
                                openDirectPaymentModal(
                                  walkInCustomer,
                                  wo.invoice_id || undefined,
                                  wo.balance_due,
                                  wo.id
                                );
                                setPaymentNotes(
                                  `One-time order ${wo.order_number} - ${wo.guest_name}`
                                );
                              }}
                              className="flex-1 h-9 text-xs font-black rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white cursor-pointer gap-1"
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                              Collect {formatCurrency(wo.balance_due)}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setSelectedCustomer(walkInCustomer);
                                setMobileView("detail");
                              }}
                              className="h-9 px-3 text-xs font-bold rounded-xl border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-800 dark:text-amber-300 cursor-pointer"
                            >
                              Khata
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {isLoading ? (
                    <div className="p-12 text-center text-xs text-muted-foreground flex flex-col items-center justify-center gap-2 bg-card rounded-2xl border border-border">
                      <RefreshCw className="h-6 w-6 animate-spin text-primary" />
                      <span className="font-semibold">Loading customer cards...</span>
                    </div>
                  ) : customers.length === 0 && !showWalkInSection ? (
                    <div className="p-12 text-center text-xs text-muted-foreground space-y-3 bg-card rounded-2xl border border-border">
                      <Users className="h-10 w-10 mx-auto text-muted-foreground/40" />
                      <p className="font-bold text-foreground text-sm">No customers found</p>
                      <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                        {searchQuery || typeFilter !== "ALL" || hasBalanceFilter
                          ? "Try clearing or modifying your search and filter criteria."
                          : "Click '+ New Customer' above to register your first client account."}
                      </p>
                    </div>
                  ) : null}
                </>
              );
            })()}
            {!isLoading && customers.length > 0 && (
              customers.map((cust) => {
                const isSelected = selectedCustomer?.id === cust.id;
                const totalCustody =
                  (cust.total_full_jars_holding || 0) +
                  (cust.total_empty_jars_holding || 0) +
                  (cust.total_damaged_jars_holding || 0);

                return (
                  <div
                    key={cust.id}
                    onClick={() => {
                      setSelectedCustomer(cust);
                      setMobileView("detail");
                    }}
                    className={`rounded-2xl p-3.5 transition-all duration-150 cursor-pointer space-y-2.5 relative overflow-hidden border-2 shadow-sm ${
                      !cust.is_active
                        ? "border-slate-300 dark:border-slate-700 bg-gradient-to-b from-slate-100 to-slate-50 dark:from-slate-900 dark:to-slate-950 opacity-85"
                        : Number(cust.current_balance) > 0
                        ? "border-rose-300 dark:border-rose-600/70 bg-gradient-to-b from-rose-50 via-white to-orange-50/70 dark:from-rose-950/50 dark:via-slate-900 dark:to-slate-900"
                        : "border-emerald-300 dark:border-emerald-600/70 bg-gradient-to-b from-emerald-50 via-white to-sky-50/70 dark:from-emerald-950/50 dark:via-slate-900 dark:to-slate-900"
                    } ${isSelected ? "ring-2 ring-sky-500 border-sky-500 shadow-md" : "hover:shadow-md active:scale-[0.99]"}`}
                  >
                    {/* Card Header: Name, Crisp Badges, Solid Khata Pill */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-base font-black text-slate-900 dark:text-white tracking-tight truncate">
                          {cust.contact_name}
                        </h3>
                        <div className="flex items-center gap-1.5 flex-wrap mt-1">
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full text-white ${
                              cust.customer_type === "B2B"
                                ? "bg-gradient-to-r from-indigo-500 to-blue-600"
                                : "bg-gradient-to-r from-sky-500 to-blue-500"
                            }`}
                          >
                            {cust.customer_type === "B2B" ? "Shop" : "Home"}
                          </span>
                          {cust.is_active ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-white bg-gradient-to-r from-emerald-500 to-teal-500 px-2 py-0.5 rounded-full">
                              <span className="h-1.5 w-1.5 rounded-full bg-white" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-white bg-slate-500 px-2 py-0.5 rounded-full">
                              Stopped
                            </span>
                          )}
                          {cust.business_name && (
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate max-w-[140px] flex items-center gap-1">
                              <Building className="h-3 w-3 text-indigo-500 shrink-0" />
                              {cust.business_name}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bold Solid Khata Button */}
                      <div className="shrink-0 flex items-center gap-1 text-[11px] font-black text-white bg-gradient-to-r from-sky-500 to-indigo-600 px-3 py-1.5 rounded-xl shadow-xs">
                        <span>Khata ›</span>
                      </div>
                    </div>

                    {/* Visual 2-Box Metric Row: Bold Colors & Crisp Contrast */}
                    <div className="grid grid-cols-2 gap-2">
                      {/* Box 1: Jars in Custody */}
                      <div
                        onClick={(e) => {
                          if (totalCustody > 0) {
                            e.stopPropagation();
                            openCollectJarsModal(cust);
                          }
                        }}
                        className={`rounded-xl p-2.5 bg-gradient-to-br from-sky-100 to-blue-50 dark:from-sky-950/60 dark:to-blue-950/40 border-2 border-sky-300/80 dark:border-sky-600/60 flex flex-col justify-between ${
                          totalCustody > 0 ? "cursor-pointer hover:border-sky-500" : ""
                        }`}
                        title={totalCustody > 0 ? "Click to collect returned jars back into stock" : undefined}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200 flex items-center gap-1">
                            <Droplets className="h-3 w-3 text-sky-600" /> Jars Held
                          </span>
                          {totalCustody > 0 && (
                            <span className="text-[9px] font-black text-white bg-sky-600 px-1.5 py-0.5 rounded-full">
                              Return
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex items-baseline gap-1">
                          <span className="text-xl font-black text-blue-700 dark:text-sky-300 leading-none">
                            {totalCustody}
                          </span>
                          <span className="text-[11px] font-bold text-blue-900/75 dark:text-sky-300/80">jars</span>
                        </div>
                      </div>

                      {/* Box 2: Pending Udhaari / Balance */}
                      <div
                        className={`rounded-xl p-2.5 flex flex-col justify-between border-2 ${
                          Number(cust.current_balance) > 0
                            ? "bg-gradient-to-br from-rose-100 to-red-50 dark:from-rose-950/60 dark:to-red-950/40 border-rose-300/90 dark:border-rose-600/60 text-rose-700 dark:text-rose-300"
                            : "bg-gradient-to-br from-emerald-100 to-teal-50 dark:from-emerald-950/60 dark:to-teal-950/40 border-emerald-300/90 dark:border-emerald-600/60 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        <span className="text-[10px] font-black uppercase tracking-wider flex items-center gap-1">
                          <DollarSign className="h-3 w-3" />
                          {Number(cust.current_balance) > 0 ? "Pending Due" : "Cleared"}
                        </span>
                        <div className="mt-1 flex items-baseline gap-1">
                          <span className="text-xl font-black leading-none">
                            {Number(cust.current_balance) > 0
                              ? formatCurrency(cust.current_balance)
                              : "₹0"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {Number(cust.total_deposit_held || 0) > 0 && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-100/90 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/60 text-[11px] font-black text-amber-900 dark:text-amber-200 w-fit">
                        <span>Security Deposit (জামানত):</span>
                        <span className="tabular-nums">{formatCurrency(cust.total_deposit_held)}</span>
                      </div>
                    )}

                    {/* Contact & Address Row */}
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <a
                        href={`tel:${cust.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-black text-sky-700 dark:text-sky-400 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <Phone className="h-3.5 w-3.5 text-sky-600" />
                        {cust.phone}
                      </a>

                      {cust.address && (
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate flex items-center gap-1">
                          <MapPin className="h-3 w-3 shrink-0 text-rose-500" />
                          <span className="truncate">{cust.address}</span>
                        </span>
                      )}
                    </div>

                    {/* Crisp Action Buttons Toolbar */}
                    <div className="flex items-center gap-1.5 pt-1">
                      <a
                        href={`tel:${cust.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="h-9 px-3 rounded-xl text-xs font-black bg-white dark:bg-slate-800 hover:bg-sky-50 text-sky-700 dark:text-sky-300 border-2 border-sky-200 dark:border-sky-700 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Call</span>
                      </a>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDirectPaymentModal(cust);
                        }}
                        className="flex-1 h-9 px-3 rounded-xl text-xs font-black bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-sm inline-flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 whitespace-nowrap"
                      >
                        <DollarSign className="h-3.5 w-3.5" />
                        <span>Collect ₹</span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openJarAdjustModal(cust, "ADD");
                        }}
                        className="h-9 px-2.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-sm inline-flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                        title="Add or edit customer jars"
                      >
                        <Droplets className="h-3.5 w-3.5" />
                        <span>Jars</span>
                      </button>

                      <Link
                        href={`/orders?new=true`}
                        onClick={(e) => e.stopPropagation()}
                        className="h-9 px-3 rounded-xl text-xs font-black bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white shadow-sm inline-flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
                        title="Create new order"
                      >
                        <Plus className="h-3.5 w-3.5 stroke-[3]" />
                        <span>Order</span>
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Always-visible Orders-Matched Pagination */}
          {totalCount > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-card px-2 shadow-xs">
              <Pagination
                currentPage={page}
                totalPages={Math.max(1, totalPages)}
                totalItems={totalCount}
                pageSize={10}
                onPageChange={(newPage) => {
                  setPage(newPage);
                  void loadCustomers(newPage);
                  if (typeof window !== "undefined") {
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
              />
            </div>
          )}
        </div>

        {/* Right Column: Customer Detailed Screen & History Tabs */}
        <div className={`lg:col-span-7 space-y-4 ${mobileView === "list" ? "hidden lg:block" : "block"}`}>
          {mobileView === "detail" && (
            <div className="lg:hidden flex items-center justify-between pb-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMobileView("list")}
                className="gap-1.5 text-xs font-semibold"
              >
                <ChevronLeft className="h-4 w-4 mr-2" />
                Back to Directory
              </Button>
              {selectedCustomer && (
                <Badge variant="primary" className="text-xs">
                  {selectedCustomer.contact_name}
                </Badge>
              )}
            </div>
          )}

          {selectedCustomer ? (
            <div className="space-y-4">
              {/* Customer Header Profile Card (Bold Gradient & Organized Actions) */}
              <Card className="border-border shadow-md overflow-hidden">
                <div
                  className={`p-3.5 sm:p-5 text-white space-y-2.5 ${
                    selectedCustomer.is_active
                      ? "bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600"
                      : "bg-gradient-to-r from-slate-600 to-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg sm:text-xl font-black tracking-tight">
                          {selectedCustomer.contact_name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white/20 text-white border border-white/25">
                          {selectedCustomer.customer_type === "B2B" ? "Shop / B2B" : "Home / B2C"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            selectedCustomer.is_active
                              ? "bg-emerald-400/25 text-emerald-100 border border-emerald-300/40"
                              : "bg-rose-500/30 text-rose-100 border border-rose-300/40"
                          }`}
                        >
                          {selectedCustomer.is_active ? "● Active" : "Stopped"}
                        </span>
                      </div>

                      {selectedCustomer.business_name && (
                        <p className="text-xs text-sky-100 font-semibold mt-1 flex items-center gap-1.5">
                          <Building className="h-3.5 w-3.5" />
                          {selectedCustomer.business_name}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Clean Single-Row/2-Col Action Bar (never wraps awkwardly on mobile) */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => openDirectPaymentModal(selectedCustomer)}
                      className="flex-1 sm:flex-none h-9 gap-1.5 text-xs bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black shadow-sm cursor-pointer justify-center whitespace-nowrap"
                    >
                      <DollarSign className="h-3.5 w-3.5" />
                      Receive Money
                    </Button>

                    {((selectedCustomer.total_full_jars_holding || 0) +
                      (selectedCustomer.total_empty_jars_holding || 0)) > 0 && (
                      <Button
                        size="sm"
                        onClick={() => openCollectJarsModal(selectedCustomer)}
                        className="flex-1 sm:flex-none h-9 gap-1.5 text-xs bg-white text-blue-700 hover:bg-sky-50 font-black shadow-sm cursor-pointer justify-center whitespace-nowrap"
                      >
                        <Droplets className="h-3.5 w-3.5" />
                        Collect Jars
                      </Button>
                    )}

                    <div className="flex items-center gap-1.5 w-full sm:w-auto">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openEditModal(selectedCustomer)}
                        className="flex-1 sm:flex-none h-9 gap-1 text-xs bg-white/15 hover:bg-white/25 border-white/30 text-white hover:text-white font-bold cursor-pointer justify-center"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setIsToggleActiveOpen(true)}
                        className="flex-1 sm:flex-none h-9 gap-1 text-xs bg-white/15 hover:bg-white/25 border-white/30 text-white hover:text-white font-bold cursor-pointer justify-center"
                      >
                        {selectedCustomer.is_active ? (
                          <>
                            <Ban className="h-3.5 w-3.5" />
                            Stop
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Start
                          </>
                        )}
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setIsDeleteOpen(true)}
                        className="h-9 w-9 p-0 shrink-0 text-xs bg-rose-500/85 hover:bg-rose-500 border-rose-300/40 text-white hover:text-white font-bold cursor-pointer"
                        title="Delete or archive this customer"
                        aria-label="Delete customer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>

                <CardContent className="p-3 sm:p-4 space-y-3">
                  {/* Compact Single-Card Contact & Limits Strip */}
                  <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-card p-2.5 sm:p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs shadow-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground block">Phone</span>
                      <a
                        href={`tel:${selectedCustomer.phone}`}
                        className="font-black text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 mt-0.5 truncate"
                      >
                        <Phone className="h-3 w-3 shrink-0" />
                        {selectedCustomer.phone || "—"}
                      </a>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground block">Limits</span>
                      <span className="font-black text-foreground mt-0.5 block truncate">
                        {formatCurrency(selectedCustomer.credit_limit)} • {selectedCustomer.max_jar_limit}J
                      </span>
                    </div>
                    <div className="col-span-2 min-w-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-border/50">
                      <span className="text-[10px] font-bold uppercase text-muted-foreground block">Address</span>
                      <p className="font-semibold text-foreground truncate mt-0.5">
                        {selectedCustomer.address || "—"}
                      </p>
                    </div>
                  </div>

                  {/* 2 CLEAN, CRUSH-PROOF SIDE-BY-SIDE KPI CARDS (Orders-matched) */}
                  <div className="grid grid-cols-2 gap-2.5">
                    {/* 1. Jars Held at Customer House */}
                    <div className="rounded-2xl border border-sky-200 dark:border-sky-600/50 bg-gradient-to-b from-white to-sky-50/80 dark:from-card dark:to-sky-950/30 p-3 shadow-xs flex flex-col justify-between gap-2">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-sky-700 dark:text-sky-300 truncate">
                          Jars Held
                        </span>
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 font-black whitespace-nowrap shrink-0">
                          বাড়িতে
                        </span>
                      </div>

                      <div className="flex items-baseline gap-1.5">
                        <p className="text-2xl sm:text-3xl font-black text-sky-600 dark:text-sky-300 leading-none">
                          {(selectedCustomer.total_full_jars_holding || 0) + (selectedCustomer.total_empty_jars_holding || 0)}
                        </p>
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          jars
                        </span>
                      </div>

                      <div className="flex flex-col gap-1">
                        <button
                          type="button"
                          onClick={() => openJarAdjustModal(selectedCustomer, "ADD")}
                          className="w-full h-8 rounded-xl text-[11px] font-black bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                        >
                          + / − Edit Jars (জার)
                        </button>
                        {((selectedCustomer.total_full_jars_holding || 0) + (selectedCustomer.total_empty_jars_holding || 0)) > 0 ? (
                          <button
                            type="button"
                            onClick={() => openCollectJarsModal(selectedCustomer)}
                            className="w-full h-8 rounded-xl text-[11px] font-black bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                          >
                            Collect Jars (ফেরত)
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate text-center">
                            No jars pending
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2. Pending Udhaari */}
                    <div
                      className={`rounded-2xl border p-3 shadow-xs flex flex-col justify-between gap-2 ${
                        Number(selectedCustomer.current_balance) > 0
                          ? "border-rose-200 dark:border-rose-600/50 bg-gradient-to-b from-white to-rose-50/80 dark:from-card dark:to-rose-950/30"
                          : "border-emerald-200 dark:border-emerald-600/50 bg-gradient-to-b from-white to-emerald-50/80 dark:from-card dark:to-emerald-950/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider truncate ${
                            Number(selectedCustomer.current_balance) > 0
                              ? "text-rose-700 dark:text-rose-300"
                              : "text-emerald-700 dark:text-emerald-300"
                          }`}
                        >
                          {Number(selectedCustomer.current_balance) > 0 ? "Pending Due" : "Balance"}
                        </span>
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded-full font-black whitespace-nowrap shrink-0 ${
                            Number(selectedCustomer.current_balance) > 0
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                              : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                          }`}
                        >
                          {Number(selectedCustomer.current_balance) > 0 ? "বাকি" : "শোধ"}
                        </span>
                      </div>

                      <p
                        className={`text-2xl sm:text-3xl font-black leading-none truncate ${
                          Number(selectedCustomer.current_balance) > 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-300"
                        }`}
                      >
                        {formatCurrency(selectedCustomer.current_balance)}
                      </p>

                      <div className="flex flex-col gap-1">
                        {Number(selectedCustomer.current_balance) > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentAmount(selectedCustomer.current_balance.toString());
                              setIsPaymentModalOpen(true);
                            }}
                            className="w-full h-8 rounded-xl text-[11px] font-black bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                          >
                            Receive Money (জমা)
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 truncate text-center">
                            All dues settled ✓
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openOpeningDueModal(selectedCustomer)}
                          className="w-full h-8 rounded-xl text-[11px] font-black bg-gradient-to-r from-rose-500 to-red-600 text-white shadow-xs cursor-pointer active:scale-95 transition-all"
                        >
                          + Prev. Due (আগের বাকি)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 3. Jar Security Deposit Card (Independent Refundable Amount) */}
                  <div className="rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white p-3.5 shadow-sm flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-100 block">
                        Jar Security Deposit (জারের জামানত)
                      </span>
                      <div className="flex items-baseline gap-1.5 mt-0.5">
                        <span className="text-2xl font-black tabular-nums leading-none">
                          {formatCurrency(selectedCustomer.total_deposit_held || 0)}
                        </span>
                        <span className="text-[11px] font-bold text-amber-100">
                          held (refundable)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openDepositModal(selectedCustomer, "ADD")}
                        className="h-9 px-3 rounded-xl bg-white text-amber-700 hover:bg-amber-50 text-xs font-black shadow-xs cursor-pointer active:scale-95"
                      >
                        + / − Deposit
                      </button>
                    </div>
                  </div>

                  {/* Dual History Ledgers & Activity Tabs */}
                  <div className="space-y-3 pt-2">
                    {/* Colorful Segmented Khata Tabs (easy to understand) */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 flex-1">
                        <button
                          type="button"
                          onClick={() => setActiveTab("orders")}
                          className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer touch-manipulation ${
                            activeTab === "orders"
                              ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm"
                              : "bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20"
                          }`}
                        >
                          Orders (অর্ডার)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("payments")}
                          className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer touch-manipulation ${
                            activeTab === "payments"
                              ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm"
                              : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                          }`}
                        >
                          Payments (টাকা জমা)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("invoices")}
                          className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer touch-manipulation ${
                            activeTab === "invoices"
                              ? "bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-sm"
                              : "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20"
                          }`}
                        >
                          Bills (বিল)
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("jars")}
                          className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer touch-manipulation ${
                            activeTab === "jars"
                              ? "bg-gradient-to-r from-cyan-500 to-sky-600 text-white shadow-sm"
                              : "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border border-cyan-500/20"
                          }`}
                        >
                          Jars (জারের হিসাব)
                        </button>
                      </div>

                      <button
                        onClick={() => loadCustomerTabData(selectedCustomer.id, activeTab)}
                        className="text-muted-foreground hover:text-foreground text-xs p-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-border bg-muted/40 shrink-0 touch-manipulation cursor-pointer"
                        title="Reload tab records"
                        aria-label="Reload tab records"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isTabLoading ? "animate-spin" : ""}`} />
                      </button>
                    </div>

                    {/* Tab 1: Orders History */}
                    {activeTab === "orders" && (
                      <div className="space-y-3.5">
                        {/* Modern High-Clarity Filter Toolbar */}
                        <div className="rounded-2xl border border-border bg-card p-3 shadow-sm space-y-2.5">
                          {/* Row 1: Quick Date Pills */}
                          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                            <span className="text-[11px] font-bold text-muted-foreground mr-1 flex items-center gap-1 shrink-0">
                              <CalendarDays className="h-3.5 w-3.5" /> Date:
                            </span>
                            {[
                              { id: "ALL", label: "All Time (সব)" },
                              { id: "TODAY", label: "Today (আজ)" },
                              { id: "7DAYS", label: "Last 7 Days (৭ দিন)" },
                              { id: "MONTH", label: "This Month (এই মাস)" },
                              { id: "CUSTOM", label: "Custom (তারিখ)" },
                            ].map((d) => (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => setOrderDatePreset(d.id as "ALL" | "TODAY" | "7DAYS" | "MONTH" | "CUSTOM")}
                                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                                  orderDatePreset === d.id
                                    ? "bg-blue-600 text-white shadow-xs"
                                    : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                                }`}
                              >
                                {d.label}
                              </button>
                            ))}
                          </div>

                          {/* Custom Date Pickers (if CUSTOM selected) */}
                          {orderDatePreset === "CUSTOM" && (
                            <div className="p-2 rounded-xl bg-muted/30 border border-border/60 flex flex-wrap items-center gap-2 text-xs">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-muted-foreground">From:</span>
                                <input
                                  type="date"
                                  value={orderFromDate}
                                  onChange={(e) => setOrderFromDate(e.target.value)}
                                  className="px-2 py-1 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
                                />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-muted-foreground">To:</span>
                                <input
                                  type="date"
                                  value={orderToDate}
                                  onChange={(e) => setOrderToDate(e.target.value)}
                                  className="px-2 py-1 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
                                />
                              </div>
                            </div>
                          )}

                          {/* Row 2: Payment and Status Filters */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                            {/* Payment Filters */}
                            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                              <span className="text-[11px] font-bold text-muted-foreground mr-1 shrink-0">
                                Payment:
                              </span>
                              {[
                                { id: "ALL", label: "All (সব)" },
                                { id: "PAID", label: "✓ Paid (পরিশোধিত)" },
                                { id: "DUE", label: "⚠️ Due (বাকি)" },
                              ].map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => setOrderPaymentFilter(p.id as "ALL" | "PAID" | "DUE")}
                                  className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                                    orderPaymentFilter === p.id
                                      ? p.id === "PAID"
                                        ? "bg-emerald-600 text-white shadow-xs"
                                        : p.id === "DUE"
                                        ? "bg-amber-600 text-white shadow-xs"
                                        : "bg-blue-600 text-white shadow-xs"
                                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                                  }`}
                                >
                                  {p.label}
                                </button>
                              ))}
                            </div>

                            {/* Status Dropdown */}
                            <div className="flex items-center gap-1.5">
                              <select
                                value={orderStatusFilter}
                                onChange={(e) => setOrderStatusFilter(e.target.value as "ALL" | "DELIVERED" | "PENDING" | "CANCELLED")}
                                className="px-2.5 py-1 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
                              >
                                <option value="ALL">All Status / সব</option>
                                <option value="DELIVERED">Delivered (সম্পন্ন)</option>
                                <option value="PENDING">Pending (বাকি)</option>
                                <option value="CANCELLED">Cancelled (বাতিল)</option>
                              </select>

                              {/* Reset Button */}
                              {(orderDatePreset !== "ALL" || orderPaymentFilter !== "ALL" || orderStatusFilter !== "ALL" || orderFromDate || orderToDate) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOrderDatePreset("ALL");
                                    setOrderPaymentFilter("ALL");
                                    setOrderStatusFilter("ALL");
                                    setOrderFromDate("");
                                    setOrderToDate("");
                                  }}
                                  className="text-xs font-bold text-rose-400 hover:text-rose-300 px-2 py-1 rounded-lg border border-rose-500/30 bg-rose-500/10 cursor-pointer"
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {(() => {
                          const today = new Date().toISOString().split("T")[0];
                          const weekAgoDate = new Date();
                          weekAgoDate.setDate(weekAgoDate.getDate() - 7);
                          const weekAgo = weekAgoDate.toISOString().split("T")[0];
                          const monthStartDate = new Date();
                          const monthStart = new Date(monthStartDate.getFullYear(), monthStartDate.getMonth(), 1).toISOString().split("T")[0];

                          const displayedOrders = customerOrders.filter((o) => {
                            if (orderStatusFilter === "DELIVERED" && o.status !== "DELIVERED") return false;
                            if (orderStatusFilter === "PENDING" && (o.status === "DELIVERED" || o.status === "CANCELLED")) return false;
                            if (orderStatusFilter === "CANCELLED" && o.status !== "CANCELLED") return false;

                            if (orderPaymentFilter === "PAID" && o.payment_status !== "PAID") return false;
                            if (orderPaymentFilter === "DUE" && o.payment_status === "PAID") return false;

                            const dDate = o.delivery_date || (o.created_at ? o.created_at.split("T")[0] : "");
                            if (orderDatePreset === "TODAY" && dDate !== today) return false;
                            if (orderDatePreset === "7DAYS" && (dDate < weekAgo || dDate > today)) return false;
                            if (orderDatePreset === "MONTH" && dDate < monthStart) return false;
                            if (orderDatePreset === "CUSTOM") {
                              if (orderFromDate && dDate < orderFromDate) return false;
                              if (orderToDate && dDate > orderToDate) return false;
                            }
                            return true;
                          });

                          if (isTabLoading) {
                            return (
                              <div className="p-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-xl border border-border">
                                <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
                                Loading customer orders...
                              </div>
                            );
                          }

                          if (displayedOrders.length === 0) {
                            return (
                              <div className="p-8 text-center text-xs text-muted-foreground bg-muted/20 rounded-2xl border border-dashed border-border space-y-1">
                                <Package className="h-7 w-7 mx-auto text-muted-foreground/50 mb-1" />
                                <p className="font-bold text-foreground">No matching orders found</p>
                                <p>Try clearing your date or status filters, or place an order from the Orders page.</p>
                              </div>
                            );
                          }

                          return (
                            <div className="space-y-3">
                              {displayedOrders.map((o) => {
                                const totalUnits = o.items ? o.items.reduce((s, it) => s + it.quantity, 0) : 0;
                                const jarUnits = o.items ? o.items.filter((it) => it.is_reusable_jar).reduce((s, it) => s + it.quantity, 0) : 0;
                                const isDelivered = o.status === "DELIVERED";
                                const isCancelled = o.status === "CANCELLED";
                                const formattedTime = o.created_at
                                  ? new Date(o.created_at).toLocaleString("en-IN", {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    })
                                  : o.delivery_date;

                                const dayLabel = o.delivery_date
                                  ? new Date(`${o.delivery_date}T00:00:00`).toLocaleDateString("en-IN", {
                                      weekday: "short",
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                    })
                                  : formattedTime;

                                return (
                                  <div
                                    key={o.id}
                                    className={`rounded-2xl border-2 border-l-4 p-3.5 shadow-sm transition-all space-y-2.5 ${
                                      isDelivered
                                        ? "border-emerald-300 dark:border-emerald-700 border-l-emerald-600 bg-gradient-to-br from-emerald-100/95 via-teal-50/90 to-emerald-50 dark:from-emerald-950/60 dark:via-teal-950/40 dark:to-slate-900"
                                        : isCancelled
                                        ? "border-rose-300 dark:border-rose-800 border-l-rose-600 bg-gradient-to-br from-rose-100/85 via-pink-50/80 to-rose-50 dark:from-rose-950/50 dark:via-pink-950/30 dark:to-slate-900 opacity-85"
                                        : "border-amber-300 dark:border-amber-700 border-l-amber-500 bg-gradient-to-br from-amber-100/95 via-yellow-50/90 to-orange-50 dark:from-amber-950/60 dark:via-orange-950/40 dark:to-slate-900"
                                    }`}
                                  >
                                    {/* Order Top Bar: Day & Date + Price */}
                                    <div className="flex items-start justify-between gap-2">
                                      <div>
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-white/85 dark:bg-slate-900/70 border border-black/10 dark:border-white/10 text-xs font-black text-foreground">
                                          <Calendar className="h-3.5 w-3.5 text-purple-600" />
                                          <span>{dayLabel}</span>
                                        </div>
                                        <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                          <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-black text-white ${
                                              isDelivered
                                                ? "bg-emerald-600"
                                                : isCancelled
                                                ? "bg-rose-600"
                                                : "bg-amber-500"
                                            }`}
                                          >
                                            {isDelivered
                                              ? "✓ Done (সম্পন্ন)"
                                              : isCancelled
                                              ? "✕ Cancelled"
                                              : "⏳ Pending (বাকি)"}
                                          </span>
                                          <span className="font-mono text-[10px] text-muted-foreground">
                                            #{o.order_number.slice(-6)}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="text-right shrink-0">
                                        <div className="text-lg font-black text-foreground">
                                          {formatCurrency(o.total_amount)}
                                        </div>
                                        <span
                                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black mt-0.5 ${
                                            o.payment_status === "PAID"
                                              ? "bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border border-emerald-500/40"
                                              : "bg-rose-500/20 text-rose-800 dark:text-rose-200 border border-rose-500/40"
                                          }`}
                                        >
                                          {o.payment_status === "PAID" ? "✓ Paid (পেয়েছি)" : "Due (বাকি)"}
                                        </span>
                                      </div>
                                    </div>

                                    {/* Products Ordered (High-Visibility Pills) */}
                                    <div className="rounded-xl bg-white/75 dark:bg-slate-900/60 border border-black/5 dark:border-white/10 p-2 space-y-1">
                                      <div className="flex items-center justify-between text-[10px] text-muted-foreground font-bold">
                                        <span>Items ({totalUnits} pcs)</span>
                                        {jarUnits > 0 && (
                                          <span className="text-sky-700 dark:text-sky-300 font-black flex items-center gap-1">
                                            <Droplets className="h-3 w-3" /> {jarUnits} Jars
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap gap-1">
                                        {o.items && o.items.length > 0 ? (
                                          o.items.map((it, idx) => (
                                            <span
                                              key={idx}
                                              className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg bg-background border border-border text-foreground"
                                            >
                                              <span>{it.is_reusable_jar ? "💧" : "📦"}</span>
                                              <span>{it.quantity} × {it.product_name}</span>
                                            </span>
                                          ))
                                        ) : (
                                          <span className="text-xs text-muted-foreground italic">No items detailed</span>
                                        )}
                                      </div>
                                    </div>

                                    {/* Footer: Driver & Delivery Status */}
                                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                                      <div className="text-xs text-muted-foreground flex items-center gap-1">
                                        {o.assigned_staff_name ? (
                                          <span className="inline-flex items-center gap-1 text-cyan-400 font-bold">
                                            <UserCheck className="h-3.5 w-3.5" />
                                            <span>Driver: {o.assigned_staff_name}</span>
                                          </span>
                                        ) : (
                                          <span className="text-muted-foreground italic">No driver assigned</span>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-1.5">
                                        {!isCancelled && (
                                          <button
                                            type="button"
                                            onClick={() => void handleOpenEditOrder(o)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 text-sky-700 dark:text-sky-300 hover:bg-sky-50 cursor-pointer active:scale-95 transition-all"
                                          >
                                            <Edit3 className="h-3 w-3" />
                                            Edit
                                          </button>
                                        )}

                                        <Badge
                                          className={`text-xs font-bold py-1 px-2.5 ${
                                            isDelivered
                                              ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                                              : isCancelled
                                              ? "bg-rose-500/20 text-rose-400 border border-rose-500/40"
                                              : "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                                          }`}
                                        >
                                          {isDelivered ? "✓ Delivered" : o.status.replace(/_/g, " ")}
                                        </Badge>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Tab 2: Payments Receipts */}
                    {activeTab === "payments" && (
                      <div className="rounded-xl border border-border overflow-hidden">
                        {isTabLoading ? (
                          <div className="p-6 text-center text-xs text-muted-foreground">
                            <RefreshCw className="h-4 w-4 animate-spin mx-auto mb-1 text-primary" />
                            Loading payment records...
                          </div>
                        ) : customerPayments.length === 0 ? (
                          <div className="p-6 text-center text-xs text-muted-foreground">
                            No payment transactions recorded for this customer.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                                <tr>
                                  <th className="py-2.5 px-3">Receipt #</th>
                                  <th className="py-2.5 px-3">Date</th>
                                  <th className="py-2.5 px-3">Method</th>
                                  <th className="py-2.5 px-3">Ref / UTR</th>
                                  <th className="py-2.5 px-3 text-right">Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {customerPayments.map((p) => (
                                  <tr key={p.id} className="hover:bg-muted/20">
                                    <td className="py-2.5 px-3 font-semibold text-foreground">
                                      {p.payment_number}
                                    </td>
                                    <td className="py-2.5 px-3 text-muted-foreground">
                                      {p.payment_date}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <Badge variant="outline" className="text-[9px] py-0">
                                        {p.payment_method}
                                      </Badge>
                                    </td>
                                    <td className="py-2.5 px-3 text-muted-foreground truncate max-w-[120px]">
                                      {p.reference_number || "—"}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-extrabold text-emerald-600 dark:text-emerald-400">
                                      +{formatCurrency(p.amount)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tab 3: Invoices & A/R */}
                    {activeTab === "invoices" && (
                      <div className="rounded-xl border border-border overflow-hidden">
                        {isTabLoading ? (
                          <div className="p-6 text-center text-xs text-muted-foreground">
                            <RefreshCw className="h-4 w-4 animate-spin mx-auto mb-1 text-primary" />
                            Loading invoices...
                          </div>
                        ) : customerInvoices.length === 0 ? (
                          <div className="p-6 text-center text-xs text-muted-foreground">
                            No billing invoices found for this customer.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                                <tr>
                                  <th className="py-2.5 px-3">Invoice #</th>
                                  <th className="py-2.5 px-3">Date</th>
                                  <th className="py-2.5 px-3 text-right">Total</th>
                                  <th className="py-2.5 px-3 text-right">Balance Due</th>
                                  <th className="py-2.5 px-3 text-center">Status</th>
                                  <th className="py-2.5 px-3 text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {customerInvoices.map((inv) => (
                                  <tr key={inv.id} className="hover:bg-muted/20">
                                    <td className="py-2.5 px-3 font-semibold text-foreground">
                                      {inv.invoice_number}
                                    </td>
                                    <td className="py-2.5 px-3 text-muted-foreground">
                                      {inv.invoice_date}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-medium text-foreground">
                                      {formatCurrency(inv.total_amount)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-bold text-rose-600 dark:text-rose-400">
                                      {formatCurrency(inv.balance_due)}
                                    </td>
                                    <td className="py-2.5 px-3 text-center">
                                      <Badge
                                        variant={
                                          inv.status === "PAID"
                                            ? "success"
                                            : inv.status === "PARTIALLY_PAID"
                                            ? "secondary"
                                            : inv.status === "CANCELLED"
                                            ? "outline"
                                            : "destructive"
                                        }
                                        className="text-[9px] py-0"
                                      >
                                        {inv.status}
                                      </Badge>
                                    </td>
                                    <td className="py-2.5 px-3 text-right">
                                      {Number(inv.balance_due) > 0 && (
                                        <button
                                          onClick={() =>
                                            openDirectPaymentModal(selectedCustomer, inv.id, Number(inv.balance_due))
                                          }
                                          className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 underline"
                                        >
                                          Pay Invoice
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tab 4: Jar Custody Movements */}
                    {activeTab === "jars" && (
                      <div className="rounded-xl border border-border overflow-hidden">
                        {isTabLoading ? (
                          <div className="p-6 text-center text-xs text-muted-foreground">
                            <RefreshCw className="h-4 w-4 animate-spin mx-auto mb-1 text-primary" />
                            Loading jar movements...
                          </div>
                        ) : customerJarMovements.length === 0 ? (
                          <div className="p-6 text-center text-xs text-muted-foreground">
                            No physical jar custody movements logged for this customer location.
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                                <tr>
                                  <th className="py-2.5 px-3">Date</th>
                                  <th className="py-2.5 px-3">Movement Type</th>
                                  <th className="py-2.5 px-3">Condition</th>
                                  <th className="py-2.5 px-3 text-right">Qty</th>
                                  <th className="py-2.5 px-3">Notes</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {customerJarMovements.map((m) => (
                                  <tr key={m.id} className="hover:bg-muted/20">
                                    <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap">
                                      {m.created_at.slice(0, 10)}
                                    </td>
                                    <td className="py-2.5 px-3 font-medium text-foreground">
                                      {m.movement_type}
                                    </td>
                                    <td className="py-2.5 px-3 text-muted-foreground text-[11px]">
                                      {m.condition_from} → {m.condition_to}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-extrabold text-blue-600 dark:text-blue-400">
                                      {m.quantity}
                                    </td>
                                    <td className="py-2.5 px-3 text-muted-foreground text-[11px] truncate max-w-[140px]">
                                      {m.notes || "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>
          ) : (
                <div className="p-12 text-center text-xs text-muted-foreground">
                  {/* Fallback UI when no customer is selected */}
                  <p className="font-semibold">No customer selected</p>
                  <Button
                    size="sm"
                    onClick={() => setMobileView("list")}
                    className="mt-4"
                  >
                    <ChevronLeft className="h-4 w-4 mr-2" />
                    Back to Customer Directory
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Add Customer Modal */}
          {isAddModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-lg rounded-2xl bg-card border border-border p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                    <Plus className="h-5 w-5 text-primary" />
                    Add New Customer (নতুন কাস্টমার যোগ করুন)
                  </h3>
                  <button
                    onClick={() => setIsAddModalOpen(false)}
                    className="text-muted-foreground hover:text-foreground text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                {/* Speed Presets Bar */}
                <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-500/20 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5 text-sky-600 fill-sky-500/30" />
                      1-Click Fast Fill Templates
                    </span>
                    <span className="text-[10px] text-sky-700 dark:text-sky-300">Prefills standard limits & info</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyQuickCustomerTemplate("B2C")}
                      className="flex-1 py-1.5 px-2 rounded-lg text-xs font-bold bg-card text-sky-900 dark:text-sky-200 border border-sky-300 dark:border-sky-800 hover:bg-primary hover:text-white shadow-xs active:scale-95 transition-all cursor-pointer"
                    >
                      🏠 Quick Home B2C
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickCustomerTemplate("B2B")}
                      className="flex-1 py-1.5 px-2 rounded-lg text-xs font-bold bg-card text-sky-900 dark:text-sky-200 border border-sky-300 dark:border-sky-800 hover:bg-primary hover:text-white shadow-xs active:scale-95 transition-all cursor-pointer"
                    >
                      🏢 Quick Corporate B2B
                    </button>
                  </div>
                </div>

                <form onSubmit={handleCreateCustomer} noValidate className="space-y-4">
                  {/* Type toggle */}
                  <div className="flex rounded-xl bg-muted p-1 border border-border">
                    <button
                      type="button"
                      onClick={() => {
                        setAddCustomerType("B2C");
                        setAddMaxJarLimit("5");
                        setAddCreditLimit("1000");
                        setAddPaymentTerms("0");
                      }}
                      className={`flex-1 py-1 text-xs font-medium rounded-md transition-all ${
                        addCustomerType === "B2C"
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Residential (B2C)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddCustomerType("B2B");
                        setAddMaxJarLimit("25");
                        setAddCreditLimit("10000");
                        setAddPaymentTerms("30");
                      }}
                      className={`flex-1 py-1 text-xs font-medium rounded-md transition-all ${
                        addCustomerType === "B2B"
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Commercial / Corporate (B2B)
                    </button>
                  </div>

                  {addCustomerType === "B2B" && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-foreground">
                          Business / Institution Name *
                        </label>
                        <span className="text-[10px] text-muted-foreground">Required for B2B</span>
                      </div>
                      <Input
                        placeholder="e.g. Apex Tech Park Pvt Ltd"
                        value={addBusinessName}
                        onChange={(e) => {
                          setAddBusinessName(e.target.value);
                          if (e.target.value.trim()) setAddFormErrors((p) => ({ ...p, businessName: undefined }));
                        }}
                        error={addFormErrors.businessName}
                        className="text-xs"
                      />
                      <ExistingNameHint
                        query={addBusinessName}
                        items={existingCustomerHints}
                        isLoading={isSearchingExistingCust}
                        entityLabel="customer"
                      />
                    </div>
                  )}

                  {/* Essential Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-foreground">
                          Contact Person Name
                        </label>
                        <span className="text-[10px] text-muted-foreground">Optional</span>
                      </div>
                      <Input
                        placeholder="e.g. Rajesh Varma"
                        value={addContactName}
                        onChange={(e) => {
                          setAddContactName(e.target.value);
                          if (e.target.value.trim().length >= 2) setAddFormErrors((p) => ({ ...p, contactName: undefined }));
                        }}
                        error={addFormErrors.contactName}
                        className="text-xs"
                      />
                      {addCustomerType !== "B2B" && (
                        <ExistingNameHint
                          query={addContactName}
                          items={existingCustomerHints}
                          isLoading={isSearchingExistingCust}
                          entityLabel="customer"
                        />
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-foreground">
                          Phone Number
                        </label>
                        <span className="text-[10px] text-muted-foreground">Optional</span>
                      </div>
                      <Input
                        placeholder="e.g. 9845011223 or 676878"
                        value={addPhone}
                        onChange={(e) => {
                          setAddPhone(e.target.value);
                          if (e.target.value.trim().length >= 6) setAddFormErrors((p) => ({ ...p, phone: undefined }));
                        }}
                        error={addFormErrors.phone}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-foreground">
                        Delivery Physical Address
                      </label>
                      <span className="text-[10px] text-muted-foreground">Optional</span>
                    </div>
                    <Input
                      placeholder="Street address, building, floor, flat/unit #"
                      value={addAddress}
                      onChange={(e) => {
                        setAddAddress(e.target.value);
                        if (e.target.value.trim().length >= 3) setAddFormErrors((p) => ({ ...p, address: undefined }));
                      }}
                      error={addFormErrors.address}
                      className="text-xs"
                    />
                  </div>

                  {/* Progressive Disclosure: Collapsible Advanced Fields */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddAdvanced((prev) => !prev)}
                      className="text-xs font-semibold text-primary hover:text-primary/80 flex items-center gap-1.5 py-1 cursor-pointer select-none"
                    >
                      {showAddAdvanced ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                      {showAddAdvanced ? "Hide Extra Details" : "+ More Options (Jar & Credit Limits, Email)"}
                    </button>

                    {showAddAdvanced && (
                      <div className="mt-2.5 p-3 rounded-xl bg-muted/30 border border-border space-y-3 animate-in fade-in-50 duration-200">
                        <div className="grid grid-cols-1 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-foreground">
                              Email Address (Optional)
                            </label>
                            <Input
                              type="email"
                              placeholder="e.g. admin@example.com"
                              value={addEmail}
                              onChange={(e) => setAddEmail(e.target.value)}
                              className="text-xs"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-foreground">
                            Delivery Instructions (Optional)
                          </label>
                          <Input
                            placeholder="e.g. Security check at gate 2, call before arrival"
                            value={addDeliveryInstructions}
                            onChange={(e) => setAddDeliveryInstructions(e.target.value)}
                            className="text-xs"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-foreground">
                              Max Jar Limit
                            </label>
                            <Input
                              type="number"
                              value={addMaxJarLimit}
                              onChange={(e) => setAddMaxJarLimit(e.target.value)}
                              min={1}
                              className="text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-foreground">
                              Credit Limit (₹)
                            </label>
                            <Input
                              type="number"
                              value={addCreditLimit}
                              onChange={(e) => setAddCreditLimit(e.target.value)}
                              min={0}
                              className="text-xs"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-foreground">
                              Payment Terms
                            </label>
                            <Input
                              type="number"
                              value={addPaymentTerms}
                              onChange={(e) => setAddPaymentTerms(e.target.value)}
                              min={0}
                              placeholder="Days"
                              className="text-xs"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-foreground">
                            Internal Notes (Optional)
                          </label>
                          <Input
                            placeholder="e.g. Preferred delivery schedule"
                            value={addNotes}
                            onChange={(e) => setAddNotes(e.target.value)}
                            className="text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsAddModalOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isSubmitting}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-4"
                    >
                      {isSubmitting ? "Registering..." : "Save Customer"}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Edit Customer Modal */}
          {isEditModalOpen && selectedCustomer && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-lg rounded-2xl bg-card border border-border p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                    <Edit3 className="h-5 w-5 text-primary" />
                    Edit Customer Account ({selectedCustomer.customer_type})
                  </h3>
                  <button
                    onClick={() => setIsEditModalOpen(false)}
                    className="text-muted-foreground hover:text-foreground text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleUpdateCustomer} noValidate className="space-y-4">
                  {selectedCustomer.customer_type === "B2B" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-foreground">
                          Business / Institution Name *
                        </label>
                        <Input
                          value={editBusinessName}
                          onChange={(e) => {
                            setEditBusinessName(e.target.value);
                            if (e.target.value.trim()) setEditFormErrors((p) => ({ ...p, businessName: undefined }));
                          }}
                          error={editFormErrors.businessName}
                          className="text-xs"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Contact Person Name *
                      </label>
                      <Input
                        value={editContactName}
                        onChange={(e) => {
                          setEditContactName(e.target.value);
                          if (e.target.value.trim().length >= 2) setEditFormErrors((p) => ({ ...p, contactName: undefined }));
                        }}
                        error={editFormErrors.contactName}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Phone Number (Optional)
                      </label>
                      <Input
                        value={editPhone}
                        onChange={(e) => {
                          setEditPhone(e.target.value);
                          if (!e.target.value.trim() || e.target.value.trim().length >= 6) {
                            setEditFormErrors((p) => ({ ...p, phone: undefined }));
                          }
                        }}
                        error={editFormErrors.phone}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Email Address
                    </label>
                    <Input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Delivery Address *
                    </label>
                    <Input
                      value={editAddress}
                      onChange={(e) => {
                        setEditAddress(e.target.value);
                        if (e.target.value.trim().length >= 3) setEditFormErrors((p) => ({ ...p, address: undefined }));
                      }}
                      error={editFormErrors.address}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Delivery Instructions
                    </label>
                    <Input
                      value={editDeliveryInstructions}
                      onChange={(e) => setEditDeliveryInstructions(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Max Jar Limit
                      </label>
                      <Input
                        type="number"
                        value={editMaxJarLimit}
                        onChange={(e) => setEditMaxJarLimit(e.target.value)}
                        min={1}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Credit Limit (₹)
                      </label>
                      <Input
                        type="number"
                        value={editCreditLimit}
                        onChange={(e) => setEditCreditLimit(e.target.value)}
                        min={0}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Payment Terms
                      </label>
                      <Input
                        type="number"
                        value={editPaymentTerms}
                        onChange={(e) => setEditPaymentTerms(e.target.value)}
                        min={0}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Internal Notes
                    </label>
                    <Input
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsEditModalOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isSubmitting}
                      className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
                    >
                      {isSubmitting ? "Saving..." : "Update Customer"}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Collect Direct Payment Modal */}
          {isPaymentModalOpen && selectedCustomer && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-md rounded-2xl bg-card border border-border p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-emerald-600" />
                    Collect Customer Payment
                  </h3>
                  <button
                    onClick={() => setIsPaymentModalOpen(false)}
                    className="text-muted-foreground hover:text-foreground text-sm font-bold"
                  >
                    ✕
                  </button>
                </div>

                {/* Customer Summary Banner */}
                <div className="rounded-xl bg-muted/40 p-3 border border-border text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-muted-foreground">Customer:</span>
                    <span className="font-bold text-foreground">{selectedCustomer.contact_name}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-muted-foreground">Outstanding Balance (A/R):</span>
                    <span className={`font-extrabold ${Number(selectedCustomer.current_balance) > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600"}`}>
                      {formatCurrency(selectedCustomer.current_balance)}
                    </span>
                  </div>
                </div>

                <form onSubmit={handleRecordPayment} noValidate className="space-y-4">
                  {/* Optional Invoice Allocation */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Allocate to Invoice (Optional)
                    </label>
                    <select
                      value={paymentInvoiceId}
                      onChange={(e) => {
                        const invId = e.target.value;
                        setPaymentInvoiceId(invId);
                        if (invId) {
                          const found = customerInvoices.find((i) => i.id === invId);
                          if (found && Number(found.balance_due) > 0) {
                            setPaymentAmount(String(found.balance_due));
                          }
                        }
                      }}
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                    >
                      <option value="">-- General Account Settlement (Auto A/R) --</option>
                      {customerInvoices
                        .filter((inv) => Number(inv.balance_due) > 0)
                        .map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.invoice_number} ({inv.invoice_date}) — Due: {formatCurrency(inv.balance_due)}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Amount */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Payment Amount (₹) *
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="e.g. 500"
                      value={paymentAmount}
                      onChange={(e) => {
                        setPaymentAmount(e.target.value);
                        if (paymentFormErrors.amount) setPaymentFormErrors((p) => ({ ...p, amount: undefined }));
                      }}
                      error={paymentFormErrors.amount}
                      className="text-xs font-bold"
                    />
                  </div>

                  {/* Payment Method */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Payment Method *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(["UPI", "CASH", "BANK_TRANSFER", "CHEQUE"] as const).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-all text-center ${
                            paymentMethod === method
                              ? "border-primary bg-primary/10 text-primary font-bold"
                              : "border-border bg-card text-muted-foreground hover:bg-muted"
                          }`}
                        >
                          {method.replace("_", " ")}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Payment Date & Reference */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Collection Date
                      </label>
                      <Input
                        type="date"
                        value={paymentDate}
                        onChange={(e) => {
                          setPaymentDate(e.target.value);
                          if (e.target.value) setPaymentFormErrors((p) => ({ ...p, date: undefined }));
                        }}
                        error={paymentFormErrors.date}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Reference / UTR #
                      </label>
                      <Input
                        placeholder="e.g. UPI-9283741"
                        value={paymentReference}
                        onChange={(e) => setPaymentReference(e.target.value)}
                        className="text-xs"
                      />
                    </div>
                  </div>

                  {/* Notes */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Receipt Notes (Optional)
                    </label>
                    <Input
                      placeholder="e.g. Office cash collection by owner"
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
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isSubmitting}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      {isSubmitting ? "Processing..." : "Confirm & Post Ledger"}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Collect Returned Jars Modal (Direct to Inventory Stock) */}
          {isReturnJarsOpen && customerForReturn && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
              <div className="w-full max-w-md rounded-3xl bg-card border-2 border-cyan-500/40 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto animate-in fade-in-50 duration-150">
                {/* Modal Header */}
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-md shadow-cyan-500/25">
                      <Droplets className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-base text-foreground leading-tight">
                        Collect Returned Jars
                      </h3>
                      <p className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                        জার ফেরত গ্রহণ ও সরাসরি গুদামে জমা
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsReturnJarsOpen(false)}
                    className="text-muted-foreground hover:text-foreground h-8 w-8 rounded-full hover:bg-muted flex items-center justify-center font-bold text-base transition-colors cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {/* Customer Summary & Current Holding Card */}
                <div className="rounded-2xl bg-cyan-500/10 border border-cyan-500/25 p-3.5 text-xs space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-800 dark:text-cyan-300">
                        Customer Account
                      </span>
                      <p className="font-black text-sm text-foreground mt-0.5">
                        {customerForReturn.contact_name}
                      </p>
                      {customerForReturn.business_name && (
                        <p className="text-[11px] text-muted-foreground font-semibold">
                          {customerForReturn.business_name}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-800 dark:text-cyan-300">
                        Jars at House
                      </span>
                      <div className="flex items-baseline justify-end gap-1 mt-0.5">
                        <span className="text-2xl font-black text-cyan-600 dark:text-cyan-400">
                          {(Number(customerForReturn.total_full_jars_holding || 0) + Number(customerForReturn.total_empty_jars_holding || 0))}
                        </span>
                        <span className="text-xs font-bold text-cyan-800/80 dark:text-cyan-400/80">
                          টি জার (Jars)
                        </span>
                      </div>
                    </div>
                  </div>

                  {customerForReturn.address && (
                    <p className="text-[11px] text-muted-foreground truncate border-t border-cyan-500/15 pt-1.5 flex items-center gap-1">
                      <MapPin className="h-3 w-3 shrink-0 text-cyan-500" />
                      {customerForReturn.address}
                    </p>
                  )}
                </div>

                <form onSubmit={handleConfirmJarReturn} className="space-y-4">
                  {/* Return Quantity Selector with Stepper & Presets */}
                  {(() => {
                    const totalCustJars =
                      Number(customerForReturn.total_full_jars_holding || 0) +
                      Number(customerForReturn.total_empty_jars_holding || 0);

                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-foreground">
                            Number of Jars Collected (কয়টি জার ফেরত নিলেন) *
                          </label>
                          <span className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400">
                            Max available: {totalCustJars}
                          </span>
                        </div>

                        {/* Stepper Input */}
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setReturnQty((prev) => Math.max(1, prev - 1))}
                            disabled={returnQty <= 1}
                            className="h-12 w-12 rounded-2xl bg-muted border border-border text-foreground font-black text-lg flex items-center justify-center hover:bg-muted/80 disabled:opacity-40 active:scale-95 transition-all cursor-pointer"
                          >
                            -
                          </button>

                          <div className="flex-1 relative">
                            <Input
                              type="number"
                              min={1}
                              max={Math.max(1, totalCustJars)}
                              value={returnQty}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                if (isNaN(val)) setReturnQty(1);
                                else setReturnQty(Math.min(totalCustJars, Math.max(1, val)));
                              }}
                              className="h-12 text-center text-xl font-black text-foreground rounded-2xl border-2 border-cyan-500/40 focus:border-cyan-500"
                            />
                            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground pointer-events-none">
                              JARS
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => setReturnQty((prev) => Math.min(totalCustJars, prev + 1))}
                            disabled={returnQty >= totalCustJars}
                            className="h-12 w-12 rounded-2xl bg-muted border border-border text-foreground font-black text-lg flex items-center justify-center hover:bg-muted/80 disabled:opacity-40 active:scale-95 transition-all cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        {/* Fast Preset Chips */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-bold text-muted-foreground mr-1">Quick:</span>
                          {[1, 2, 3, 5].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={preset > totalCustJars}
                              onClick={() => setReturnQty(preset)}
                              className={`px-3 py-1 text-xs font-bold rounded-xl border transition-all cursor-pointer active:scale-95 ${
                                returnQty === preset
                                  ? "bg-cyan-500 text-white border-cyan-500 shadow-sm shadow-cyan-500/25"
                                  : "bg-muted/60 hover:bg-muted border-border text-foreground disabled:opacity-30 disabled:pointer-events-none"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}

                          {totalCustJars > 0 && (
                            <button
                              type="button"
                              onClick={() => setReturnQty(totalCustJars)}
                              className={`ml-auto px-3 py-1 text-xs font-black rounded-xl border transition-all cursor-pointer active:scale-95 ${
                                returnQty === totalCustJars
                                  ? "bg-gradient-to-r from-cyan-600 to-blue-600 text-white border-cyan-500 shadow-sm"
                                  : "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/30 hover:bg-cyan-500/20"
                              }`}
                            >
                              All ({totalCustJars} Jars)
                            </button>
                          )}
                        </div>

                        {/* Real-Time Custody Calculation */}
                        <div className="p-3 rounded-2xl bg-muted/50 border border-border space-y-1.5 text-xs">
                          <div className="flex items-center justify-between text-muted-foreground">
                            <span>Current Jars at Customer House:</span>
                            <span className="font-bold text-foreground">{totalCustJars} Jars</span>
                          </div>
                          <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 font-semibold">
                            <span>Minus Collected Jars:</span>
                            <span className="font-bold">-{returnQty} Jars</span>
                          </div>
                          <div className="flex items-center justify-between pt-1.5 border-t border-border font-black text-sm">
                            <span className="text-foreground">Remaining Customer Balance:</span>
                            <span className="text-cyan-600 dark:text-cyan-400">
                              {Math.max(0, totalCustJars - returnQty)} Jars
                            </span>
                          </div>
                        </div>

                        {/* Automatic Warehouse Deposit Banner */}
                        <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-bold text-emerald-800 dark:text-emerald-300">
                              Automatic Warehouse Stock Deposit
                            </p>
                            <p className="text-[11px] text-emerald-700/90 dark:text-emerald-400/90 font-medium leading-relaxed">
                              These <span className="font-black text-emerald-600 dark:text-emerald-300">+{returnQty} jars</span> will be automatically added into your warehouse inventory stock balance immediately upon confirmation.
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Optional Notes */}
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Collection Notes (ঐচ্ছিক মন্তব্য)
                    </label>
                    <Input
                      placeholder="e.g. Returned directly to delivery staff / drop off at store"
                      value={returnNotes}
                      onChange={(e) => setReturnNotes(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  {/* Modal Actions */}
                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsReturnJarsOpen(false)}
                      disabled={isSubmittingReturn}
                      className="rounded-xl text-xs cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isSubmittingReturn}
                      className="bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black rounded-xl shadow-md shadow-cyan-600/20 active:scale-95 transition-all cursor-pointer"
                    >
                      {isSubmittingReturn ? "Depositing..." : `Confirm Return (+${returnQty} to Stock)`}
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* Confirm Deactivation / Reactivation Dialog */}
          {selectedCustomer && (
            <ConfirmDialog
              isOpen={isToggleActiveOpen}
              onClose={() => setIsToggleActiveOpen(false)}
              onConfirm={handleToggleActive}
              title={
                selectedCustomer.is_active
                  ? `Deactivate ${selectedCustomer.contact_name}?`
                  : `Reactivate ${selectedCustomer.contact_name}?`
              }
              description={
                selectedCustomer.is_active
                  ? "Deactivating will prevent new delivery dispatches to this account. Historical orders, payments, invoices, and jar custody balances are strictly preserved."
                  : "Reactivating will restore this client account for active route delivery dispatches and orders."
              }
              confirmLabel={selectedCustomer.is_active ? "Deactivate Account" : "Reactivate Account"}
              variant={selectedCustomer.is_active ? "destructive" : "primary"}
              isLoading={isSubmitting}
            />
          )}

          {/* Jar Security Deposit Modal */}
          {selectedCustomer && (
            <Dialog
              isOpen={isDepositModalOpen}
              onClose={() => !isSavingDeposit && setIsDepositModalOpen(false)}
              title={`Jar Security — ${selectedCustomer.contact_name}`}
              description="Add ₹150 when jar is taken, refund ₹150 when returned"
            >
              <form onSubmit={handleSaveDeposit} className="space-y-3">
                <div className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white p-3 flex items-center justify-between text-xs font-black">
                  <span>Current Security Held (জামানত):</span>
                  <span className="text-base tabular-nums">
                    {formatCurrency(selectedCustomer.total_deposit_held || 0)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "ADD" as const, label: "+ Take (যোগ)" },
                      { id: "REFUND" as const, label: "− Refund (ফেরত)" },
                      { id: "SET" as const, label: "= Set Exact" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setDepositMode(m.id);
                        setDepositAmountInput(
                          m.id === "SET" ? String(selectedCustomer.total_deposit_held || 0) : "150"
                        );
                      }}
                      className={`py-2.5 px-2 rounded-xl text-[11px] font-black border cursor-pointer ${
                        depositMode === m.id
                          ? m.id === "ADD"
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : m.id === "REFUND"
                            ? "bg-rose-600 text-white border-rose-600"
                            : "bg-amber-500 text-white border-amber-500"
                          : "bg-card text-foreground border-border"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <Input
                  label={
                    depositMode === "ADD"
                      ? "Deposit Amount Taken (₹)"
                      : depositMode === "REFUND"
                      ? "Deposit Amount Refunded (₹)"
                      : "Exact Total Security Held (₹)"
                  }
                  type="number"
                  min={depositMode === "SET" ? 0 : 1}
                  step="1"
                  value={depositAmountInput}
                  onChange={(e) => setDepositAmountInput(e.target.value)}
                  required
                />

                <div className="flex gap-1.5">
                  {[150, 300, 450, 600].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setDepositAmountInput(String(amt))}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                        Number(depositAmountInput) === amt
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-muted text-foreground border-border"
                      }`}
                    >
                      ₹{amt}
                    </button>
                  ))}
                </div>

                <div className="rounded-xl bg-muted/60 border border-border p-2.5 flex justify-between text-xs font-bold">
                  <span>New Security Deposit:</span>
                  <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums">
                    {formatCurrency(
                      depositMode === "ADD"
                        ? (selectedCustomer.total_deposit_held || 0) + (Number(depositAmountInput) || 0)
                        : depositMode === "REFUND"
                        ? Math.max(0, (selectedCustomer.total_deposit_held || 0) - (Number(depositAmountInput) || 0))
                        : Math.max(0, Number(depositAmountInput) || 0)
                    )}
                  </span>
                </div>

                <Button
                  type="submit"
                  disabled={isSavingDeposit}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black cursor-pointer"
                >
                  {isSavingDeposit ? "Saving..." : "Save Security Deposit"}
                </Button>
              </form>
            </Dialog>
          )}

          {/* Delete / Archive Customer Dialog */}
          {selectedCustomer && (
            <ConfirmDialog
              isOpen={isDeleteOpen}
              onClose={() => setIsDeleteOpen(false)}
              onConfirm={handleDeleteCustomer}
              title={`Delete ${selectedCustomer.contact_name}?`}
              description={
                "Customers with existing orders, invoices, payments, or jar movements are safely archived (deactivated) instead of physically deleted, so financial and custody history is never lost. Customers with no history are permanently removed."
              }
              confirmLabel="Delete Customer"
              variant="destructive"
              isLoading={isSubmitting}
            />
          )}

          <EditOrderModal
            order={orderToEdit}
            products={catalogProducts}
            staffList={staffOptions}
            isOpen={Boolean(orderToEdit)}
            onClose={() => setOrderToEdit(null)}
            onSaved={async () => {
              if (selectedCustomer) {
                customerTabCache.delete(`${selectedCustomer.id}:orders`);
                customerTabCache.delete(`${selectedCustomer.id}:invoices`);
                customerTabCache.delete(`${selectedCustomer.id}:jars`);
                await Promise.all([
                  loadCustomers(page, true),
                  loadCustomerTabData(selectedCustomer.id, "orders"),
                ]);
              }
            }}
          />

      {/* Inline Customer Jar Adjust Modal (Add / Subtract / Set Exact) */}
      <Dialog
        isOpen={Boolean(jarAdjustCustomer)}
        onClose={() => !isSavingJarAdjust && setJarAdjustCustomer(null)}
        title={
          jarAdjustCustomer
            ? `Manage Jars — ${jarAdjustCustomer.business_name || jarAdjustCustomer.contact_name}`
            : "Manage Customer Jars"
        }
        description="Add previous jars or adjust holding. Logged automatically in this customer's Khata."
      >
        {jarAdjustCustomer && (() => {
          const curHolding =
            (jarAdjustCustomer.total_full_jars_holding || 0) +
            (jarAdjustCustomer.total_empty_jars_holding || 0);
          const q = Math.max(0, Math.round(Number(jarAdjustQty) || 0));
          const nextHolding =
            jarAdjustMode === "ADD"
              ? curHolding + q
              : jarAdjustMode === "SUBTRACT"
              ? Math.max(0, curHolding - q)
              : q;

          return (
            <form onSubmit={handleSaveJarAdjust} className="space-y-3">
              <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-2.5 flex items-center justify-between text-xs font-black text-amber-900 dark:text-amber-200">
                <span>Current Jars at House:</span>
                <span className="text-base tabular-nums">{curHolding}</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-muted">
                {(
                  [
                    { id: "ADD", label: "+ Add" },
                    { id: "SUBTRACT", label: "− Remove" },
                    { id: "SET", label: "= Set Exact" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setJarAdjustMode(m.id)}
                    className={`h-9 rounded-lg text-xs font-black cursor-pointer transition-all ${
                      jarAdjustMode === m.id
                        ? m.id === "SUBTRACT"
                          ? "bg-rose-600 text-white shadow-xs"
                          : m.id === "SET"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <Input
                label="Jar Quantity (সংখ্যা)"
                type="number"
                min={jarAdjustMode === "SET" ? "0" : "1"}
                step="1"
                value={jarAdjustQty}
                onChange={(e) => setJarAdjustQty(e.target.value)}
                required
              />

              <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/30 p-2.5 flex items-center justify-between text-xs font-black text-sky-900 dark:text-sky-200">
                <span>New Jars at House:</span>
                <span className="text-base tabular-nums">
                  {curHolding} → {nextHolding}
                </span>
              </div>

              <Input
                label="Notes (Optional)"
                value={jarAdjustNotes}
                onChange={(e) => setJarAdjustNotes(e.target.value)}
                placeholder="e.g. Previous jars already at customer's house"
              />

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setJarAdjustCustomer(null)}
                  disabled={isSavingJarAdjust}
                  className="h-10 px-4 rounded-xl text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingJarAdjust}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-black cursor-pointer"
                >
                  {isSavingJarAdjust ? "Saving..." : "Save Jars"}
                </Button>
              </div>
            </form>
          );
        })()}
      </Dialog>

      {/* Add Previous / Opening Due Modal */}
      <Dialog
        isOpen={Boolean(openingDueCustomer)}
        onClose={() => !isSavingOpeningDue && setOpeningDueCustomer(null)}
        title={
          openingDueCustomer
            ? `Add Previous Due — ${openingDueCustomer.business_name || openingDueCustomer.contact_name}`
            : "Add Previous Due"
        }
        description="Creates an audited OPEN- invoice in Khata so you can track and collect old due cleanly."
      >
        {openingDueCustomer && (() => {
          const curBal = Number(openingDueCustomer.current_balance || 0);
          const addAmt = Math.max(0, Number(openingDueAmount) || 0);
          const nextBal = Math.round((curBal + addAmt) * 100) / 100;
          return (
            <form onSubmit={handleSaveOpeningDue} className="space-y-3">
              <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 p-2.5 flex items-center justify-between text-xs font-black text-rose-900 dark:text-rose-200">
                <span>Current Balance Due:</span>
                <span className="text-base tabular-nums">{formatCurrency(curBal)}</span>
              </div>

              <Input
                label="Previous Due Amount (₹)"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="e.g. 1000"
                value={openingDueAmount}
                onChange={(e) => setOpeningDueAmount(e.target.value)}
                required
              />

              <Input
                label="Date (IST)"
                type="date"
                value={openingDueDate}
                onChange={(e) => setOpeningDueDate(e.target.value)}
                required
              />

              <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/30 p-2.5 flex items-center justify-between text-xs font-black text-sky-900 dark:text-sky-200">
                <span>New Total Due:</span>
                <span className="text-base tabular-nums">
                  {formatCurrency(curBal)} → {formatCurrency(nextBal)}
                </span>
              </div>

              <Input
                label="Notes / Reason (Optional)"
                value={openingDueNotes}
                onChange={(e) => setOpeningDueNotes(e.target.value)}
                placeholder="e.g. Old pending balance before starting app"
              />

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpeningDueCustomer(null)}
                  disabled={isSavingOpeningDue}
                  className="h-10 px-4 rounded-xl text-xs font-bold"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={isSavingOpeningDue}
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 text-white text-xs font-black cursor-pointer"
                >
                  {isSavingOpeningDue ? "Saving..." : "Add Previous Due"}
                </Button>
              </div>
            </form>
          );
        })()}
      </Dialog>
    </div>
  );
}
