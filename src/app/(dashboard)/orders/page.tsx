"use client";

import * as React from "react";
import {
  Plus,
  Minus,
  Search,
  ShoppingCart,
  Trash2,
  AlertTriangle,
  RefreshCw,
  Ban,
  Package,
  Zap,
  CheckCircle2,
  UserCheck,
  Truck,
  Store,
  Receipt,
  Users,
  MapPin,
  DollarSign,
  X,
  Droplets,
  Calendar,
  CalendarDays,
  Phone,
  Filter,
  Pencil,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { LoadingState } from "@/components/ui/LoadingState";
import { OrderBookingCalendar } from "@/components/orders/OrderBookingCalendar";
import { EditOrderModal } from "@/components/orders/EditOrderModal";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { useIdempotentSubmit } from "@/lib/idempotency";
import { formatWalkInNotes, parseWalkInOrder } from "@/lib/walkin";
import { getOrCreateWalkInCustomer } from "@/modules/orders/walkin.service";
import {
  getOrders,
  createOrder,
  cancelCustomerOrder,
  executeDeliveryStop,
  assignOrderStaff,
} from "@/modules/orders/order.service";
import { OrderRecord, CreateOrderInput, OrderStatus } from "@/modules/orders/order.schema";
import { getOperationalStaffList } from "@/modules/staff/staff.service";
import {
  getCustomers,
  getCustomerSpecialPrices,
  createCustomer,
} from "@/modules/customers/customer.service";
import { getProducts } from "@/modules/products/product.service";
import { upsertCustomerSpecialPrice } from "@/modules/pricing/special-price.service";
import { CustomerRecord } from "@/modules/customers/customer.schema";
import { StaffRecord } from "@/modules/staff/staff.schema";
import { ProductRecord } from "@/modules/products/product.schema";
import { formatCurrency } from "@/lib/utils";

interface OrderItemFormRow {
  product_id: string;
  quantity: number;
  unit_price: number;
  base_unit_price: number;
}

const ORDERS_STORAGE_KEY = "aquatrack_orders_cache_v2";
const ORDERS_CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL for zero-latency instant transitions

// Module-level client cache for instant zero-latency transitions
let cachedOrdersState: {
  orders: OrderRecord[];
  customers: CustomerRecord[];
  staffList: StaffRecord[];
  products: ProductRecord[];
  timestamp: number;
} | null = null;

function getInitialOrdersData() {
  if (cachedOrdersState && cachedOrdersState.orders.length > 0) {
    return cachedOrdersState;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.orders)) {
          cachedOrdersState = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }
  return { orders: [], customers: [], staffList: [], products: [] };
}

export default function OrdersPage() {
  const { addToast } = useToast();
  const orderIdempotency = useIdempotentSubmit("ord");

  const initialData = React.useMemo(() => getInitialOrdersData(), []);

  // State with instant cache initialization
  const [orders, setOrders] = React.useState<OrderRecord[]>(() => initialData.orders || []);
  const [customers, setCustomers] = React.useState<CustomerRecord[]>(() => initialData.customers || []);
  const [staffList, setStaffList] = React.useState<StaffRecord[]>(() => initialData.staffList || []);
  const [products, setProducts] = React.useState<ProductRecord[]>(() => initialData.products || []);
  const [customerSpecialPrices, setCustomerSpecialPrices] = React.useState<Record<string, number>>({});

  const [isLoading, setIsLoading] = React.useState<boolean>(() => initialData.orders.length === 0);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const ordersLoadInFlightRef = React.useRef(false);

  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [dateFilter, setDateFilter] = React.useState<"ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM">("ALL");
  const [customDateFrom, setCustomDateFrom] = React.useState<string>("");
  const [customDateTo, setCustomDateTo] = React.useState<string>("");
  const [paymentFilter, setPaymentFilter] = React.useState<"ALL" | "PAID" | "DUE">("ALL");
  const [staffFilter, setStaffFilter] = React.useState<string>("ALL");
  const [viewMode, setViewMode] = React.useState<"calendar" | "list">("calendar");
  const [selectedCalendarDate, setSelectedCalendarDate] = React.useState<string>(
    () => new Date().toISOString().split("T")[0]
  );

  // Create Order Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false);
  const [isOneTimeOrder, setIsOneTimeOrder] = React.useState(false);
  const [guestName, setGuestName] = React.useState("");
  const [guestPhone, setGuestPhone] = React.useState("");
  const [showOneTimeOnly, setShowOneTimeOnly] = React.useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = React.useState("");
  const [assignedStaffId, setAssignedStaffId] = React.useState("");
  const [isSelfPickup, setIsSelfPickup] = React.useState(false);
  const [deliveryDate, setDeliveryDate] = React.useState(new Date().toISOString().split("T")[0]);
  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [orderNotes, setOrderNotes] = React.useState("");
  const [itemRows, setItemRows] = React.useState<OrderItemFormRow[]>([]);
  const [orderCatalogCategory, setOrderCatalogCategory] = React.useState<string>("ALL");
  const [orderCatalogSearch, setOrderCatalogSearch] = React.useState<string>("");
  const [customerSearch, setCustomerSearch] = React.useState<string>("");
  const [serverSearchedCustomers, setServerSearchedCustomers] = React.useState<CustomerRecord[]>([]);
  const [isSearchingCustomers, setIsSearchingCustomers] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [orderFormErrors, setOrderFormErrors] = React.useState<{
    customer?: string;
    deliveryDate?: string;
    deliveryAddress?: string;
    items?: string;
  }>({});
  const [priceDrafts, setPriceDrafts] = React.useState<Record<string, string>>({});
  const [savePriceForFutureOrders, setSavePriceForFutureOrders] = React.useState(false);
  const [showQuickAddCustomer, setShowQuickAddCustomer] = React.useState(false);
  const [quickCustName, setQuickCustName] = React.useState("");
  const [quickCustPhone, setQuickCustPhone] = React.useState("");
  const [quickCustAddress, setQuickCustAddress] = React.useState("");
  const [quickCustErrors, setQuickCustErrors] = React.useState<{
    name?: string;
    phone?: string;
    address?: string;
  }>({});
  const [isCreatingQuickCustomer, setIsCreatingQuickCustomer] = React.useState(false);

  const customerSectionRef = React.useRef<HTMLDivElement | null>(null);
  const deliveryDateRef = React.useRef<HTMLDivElement | null>(null);
  const deliveryAddressRef = React.useRef<HTMLDivElement | null>(null);
  const itemsSectionRef = React.useRef<HTMLDivElement | null>(null);

  // Cancellation Modal State
  const [orderToCancel, setOrderToCancel] = React.useState<OrderRecord | null>(null);
  const [orderToEdit, setOrderToEdit] = React.useState<OrderRecord | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [isCancelling, setIsCancelling] = React.useState(false);

  // Direct Delivery Modal State
  const [orderToDeliver, setOrderToDeliver] = React.useState<OrderRecord | null>(null);
  const [deliverStaffId, setDeliverStaffId] = React.useState<string>("");
  const [deliverQty, setDeliverQty] = React.useState<number>(1);
  const [emptyCollected, setEmptyCollected] = React.useState<number>(0);
  const [amountCollected, setAmountCollected] = React.useState<number>(0);
  const [paymentMethod, setPaymentMethod] = React.useState<"CASH" | "UPI" | "CREDIT">("CASH");
  const [deliveryNotes, setDeliveryNotes] = React.useState<string>("");
  const [deliverStaffError, setDeliverStaffError] = React.useState<string>("");
  const [isDelivering, setIsDelivering] = React.useState(false);

  // Quick Staff Reassignment Modal State
  const [orderToReassign, setOrderToReassign] = React.useState<OrderRecord | null>(null);
  const [isReassigning, setIsReassigning] = React.useState(false);

  useSubmitLoadingSync(isSubmitting, "Creating Order...", "নতুন অর্ডার তৈরি হচ্ছে...");
  useSubmitLoadingSync(isDelivering, "Completing Delivery...", "ডেলিভারি সম্পন্ন হচ্ছে...");
  useSubmitLoadingSync(isCancelling, "Cancelling Order...", "অর্ডার বাতিল হচ্ছে...");
  useSubmitLoadingSync(isReassigning, "Assigning Driver...", "ড্রাইভার পরিবর্তন হচ্ছে...");

  // Load initial data
  const loadData = React.useCallback(async (forceRefresh = false) => {
    const now = Date.now();
    const hasFreshCache =
      !forceRefresh &&
      cachedOrdersState &&
      cachedOrdersState.orders.length > 0 &&
      now - (cachedOrdersState.timestamp || 0) < ORDERS_CACHE_TTL_MS;

    if (hasFreshCache) {
      return;
    }

    if (ordersLoadInFlightRef.current) {
      return;
    }
    ordersLoadInFlightRef.current = true;

    if (!cachedOrdersState || cachedOrdersState.orders.length === 0) {
      setIsLoading(true);
    }
    setLoadError(null);
    try {
      const [ordersRes, custRes, staffRes, prodRes] = await Promise.all([
        getOrders(),
        getCustomers({ status: "ACTIVE", pageSize: 500 }),
        getOperationalStaffList(),
        getProducts({ isActive: true, pageSize: 500 }),
      ]);

      if (!ordersRes.success) {
        throw new Error(ordersRes.error || "Failed to load orders.");
      }

      if (!custRes.success) {
        addToast({
          type: "error",
          title: "Customer Connection Issue",
          message: custRes.error || "Could not load customers from database.",
        });
      }
      if (!prodRes.success) {
        addToast({
          type: "error",
          title: "Product Connection Issue",
          message: prodRes.error || "Could not load products from database.",
        });
      }
      if (!staffRes.success) {
        addToast({
          type: "error",
          title: "Staff Connection Issue",
          message: staffRes.error || "Could not load delivery staff list.",
        });
      }

      const freshOrders = ordersRes.data || [];
      const freshCustomers = custRes.success && custRes.data ? custRes.data.items : cachedOrdersState?.customers || [];
      const freshStaff = staffRes.success && staffRes.data ? staffRes.data.filter((s) => s.is_active !== false) : cachedOrdersState?.staffList || [];
      const freshProducts = prodRes.success && prodRes.data?.items ? prodRes.data.items.filter((p) => p.is_active) : cachedOrdersState?.products || [];

      setOrders(freshOrders);
      setCustomers(freshCustomers);
      setStaffList(freshStaff);
      setProducts(freshProducts);

      const freshState = {
        orders: freshOrders,
        customers: freshCustomers,
        staffList: freshStaff,
        products: freshProducts,
        timestamp: Date.now(),
      };
      cachedOrdersState = freshState;

      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(freshState));
        } catch {
          // Ignore quota errors
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load dashboard data.";
      setLoadError(msg);
    } finally {
      ordersLoadInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [addToast]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle Customer Selection in Create Modal
  const handleCustomerChange = async (customerId: string) => {
    setSelectedCustomerId(customerId);
    if (customerId) {
      setOrderFormErrors((prev) => ({ ...prev, customer: undefined }));
    }
    const cust =
      customers.find((c) => c.id === customerId) ||
      serverSearchedCustomers.find((c) => c.id === customerId);
    if (cust) {
      if (!isSelfPickup) {
        setDeliveryAddress(cust.address || "");
        if ((cust.address || "").trim().length >= 5) {
          setOrderFormErrors((prev) => ({ ...prev, deliveryAddress: undefined }));
        }
      }
      // Ensure selected customer exists in primary customers array
      if (!customers.some((c) => c.id === cust.id)) {
        setCustomers((prev) => [cust, ...prev]);
      }
    } else if (!isSelfPickup) {
      setDeliveryAddress("");
    }

    if (customerId) {
      const priceRes = await getCustomerSpecialPrices(customerId);
      const specialMap = priceRes.success && priceRes.data ? priceRes.data : {};
      setCustomerSpecialPrices(specialMap);

      // Re-evaluate unit prices for existing item rows if customer has special pricing
      const nextDrafts: Record<string, string> = {};
      setItemRows((prev) =>
        prev.map((row) => {
          const prod = products.find((p) => p.id === row.product_id);
          const effectivePrice = specialMap[row.product_id] ?? (prod ? Number(prod.default_sale_price) : row.base_unit_price);
          nextDrafts[row.product_id] = String(effectivePrice);
          return {
            ...row,
            unit_price: effectivePrice,
            base_unit_price: effectivePrice,
          };
        })
      );
      setPriceDrafts(nextDrafts);
    } else {
      setCustomerSpecialPrices({});
      const nextDrafts: Record<string, string> = {};
      setItemRows((prev) =>
        prev.map((row) => {
          const prod = products.find((p) => p.id === row.product_id);
          const effectivePrice = prod ? Number(prod.default_sale_price) : row.base_unit_price;
          nextDrafts[row.product_id] = String(effectivePrice);
          return {
            ...row,
            unit_price: effectivePrice,
            base_unit_price: effectivePrice,
          };
        })
      );
      setPriceDrafts(nextDrafts);
    }
  };

  // Open Create Order Modal with initial product row
  const openCreateModal = (presetDate?: string) => {
    setIsOneTimeOrder(false);
    setGuestName("");
    setGuestPhone("");
    setSelectedCustomerId("");
    setAssignedStaffId("");
    setIsSelfPickup(false);
    setDeliveryDate(
      typeof presetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(presetDate)
        ? presetDate
        : new Date().toISOString().split("T")[0]
    );
    setDeliveryAddress("");
    setOrderNotes("");
    setCustomerSearch("");
    setServerSearchedCustomers([]);
    setOrderCatalogSearch("");
    setOrderCatalogCategory("ALL");
    setOrderFormErrors({});
    setPriceDrafts({});
    setSavePriceForFutureOrders(false);
    setShowQuickAddCustomer(false);
    setQuickCustName("");
    setQuickCustPhone("");
    setQuickCustAddress("");
    setQuickCustErrors({});
    setCustomerSpecialPrices({});

    // Always start with an empty cart so the user selects only the items they want
    setItemRows([]);

    setIsCreateModalOpen(true);
  };

  // Check URL query parameter to auto-open create modal if navigated from Quick Action
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("new") === "true") {
        // Wait until products finish loading so the default item row and price editor populate identically to clicking + New Order
        if (products.length === 0 && (isLoading || ordersLoadInFlightRef.current)) {
          return;
        }
        openCreateModal();
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products.length, customers.length, isLoading]);

  // Apply quick jar bundle preset (1, 2, 5, 10, 15, 20, 25, 50 jars)
  const applyJarBundle = (targetQty: number) => {
    const jarProd = products.find((p) => p.is_reusable_jar) || products[0];
    if (!jarProd) return;

    setOrderFormErrors((prev) => ({ ...prev, items: undefined }));
    const price = customerSpecialPrices[jarProd.id] ?? Number(jarProd.default_sale_price);

    setItemRows((prev) => {
      const idx = prev.findIndex((r) => r.product_id === jarProd.id);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, quantity: targetQty, base_unit_price: price } : r));
      }
      return [
        ...prev,
        {
          product_id: jarProd.id,
          quantity: targetQty,
          unit_price: price,
          base_unit_price: price,
        },
      ];
    });
    setPriceDrafts((prev) => (prev[jarProd.id] !== undefined ? prev : { ...prev, [jarProd.id]: String(price) }));
  };


  // POS Stepper & Cart helpers
  const getProductQty = (productId: string): number => {
    const row = itemRows.find((r) => r.product_id === productId);
    return row ? row.quantity : 0;
  };

  const updateProductQty = (prod: ProductRecord, newQty: number) => {
    const price = customerSpecialPrices[prod.id] ?? Number(prod.default_sale_price);
    if (newQty <= 0) {
      setItemRows((prev) => prev.filter((r) => r.product_id !== prod.id));
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[prod.id];
        return next;
      });
    } else {
      setOrderFormErrors((prev) => ({ ...prev, items: undefined }));
      setItemRows((prev) => {
        const idx = prev.findIndex((r) => r.product_id === prod.id);
        if (idx >= 0) {
          return prev.map((r, i) => (i === idx ? { ...r, quantity: newQty, base_unit_price: price } : r));
        }
        return [
          ...prev,
          {
            product_id: prod.id,
            quantity: newQty,
            unit_price: price,
            base_unit_price: price,
          },
        ];
      });
      setPriceDrafts((prev) => (prev[prod.id] !== undefined ? prev : { ...prev, [prod.id]: String(price) }));
    }
  };

  const updateItemRowPrice = (productId: string, rawVal: string) => {
    setPriceDrafts((prev) => ({ ...prev, [productId]: rawVal }));
    const parsed = parseFloat(rawVal);
    if (!isNaN(parsed) && parsed >= 0) {
      setItemRows((prev) =>
        prev.map((r) => (r.product_id === productId ? { ...r, unit_price: Math.round(parsed * 100) / 100 } : r))
      );
    }
  };

  const resetItemRowPrice = (productId: string) => {
    setItemRows((prev) =>
      prev.map((r) => {
        if (r.product_id === productId) {
          setPriceDrafts((d) => ({ ...d, [productId]: String(r.base_unit_price) }));
          return { ...r, unit_price: r.base_unit_price };
        }
        return r;
      })
    );
  };

  const overriddenRows = React.useMemo(
    () => itemRows.filter((r) => Math.abs(r.unit_price - r.base_unit_price) > 0.001),
    [itemRows]
  );
  const hasPriceOverride = overriddenRows.length > 0;

  const addProductQtyDelta = (prod: ProductRecord, delta: number) => {
    const current = getProductQty(prod.id);
    updateProductQty(prod, Math.max(0, current + delta));
  };

  const selectedCustomer = React.useMemo(
    () =>
      customers.find((c) => c.id === selectedCustomerId) ||
      serverSearchedCustomers.find((c) => c.id === selectedCustomerId),
    [customers, serverSearchedCustomers, selectedCustomerId]
  );

  // Server-side customer search fallback so stores with >500 customers still match every customer
  React.useEffect(() => {
    const q = customerSearch.trim();
    if (!isCreateModalOpen || q.length < 2) {
      setServerSearchedCustomers([]);
      setIsSearchingCustomers(false);
      return;
    }
    let cancelled = false;
    setIsSearchingCustomers(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await getCustomers({ search: q, status: "ACTIVE", pageSize: 50 });
        if (!cancelled && res.success && res.data) {
          setServerSearchedCustomers(res.data.items);
        }
      } finally {
        if (!cancelled) setIsSearchingCustomers(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customerSearch, isCreateModalOpen]);

  const filteredCustomers = React.useMemo(() => {
    if (!customerSearch.trim()) return customers;
    const q = customerSearch.toLowerCase().trim();
    const localMatches = customers.filter(
      (c) =>
        c.contact_name.toLowerCase().includes(q) ||
        (c.business_name && c.business_name.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(q)) ||
        (c.address && c.address.toLowerCase().includes(q))
    );
    const seen = new Set(localMatches.map((c) => c.id));
    const merged = [...localMatches];
    for (const sc of serverSearchedCustomers) {
      if (!seen.has(sc.id)) {
        seen.add(sc.id);
        merged.push(sc);
      }
    }
    return merged;
  }, [customers, serverSearchedCustomers, customerSearch]);

  const handleQuickAddCustomer = async () => {
    const name = quickCustName.trim();
    const phone = quickCustPhone.trim();
    const address = quickCustAddress.trim();

    const errs: { name?: string; phone?: string; address?: string } = {};
    if (name.length < 2) errs.name = "Customer name must be at least 2 characters.";
    if (phone.length < 6) errs.phone = "Phone number must be at least 6 digits.";
    if (address.length < 3) errs.address = "Delivery address must be at least 3 characters.";

    if (Object.keys(errs).length > 0) {
      setQuickCustErrors(errs);
      return;
    }

    setIsCreatingQuickCustomer(true);
    try {
      const res = await createCustomer({
        customer_type: "B2C",
        contact_name: name,
        phone,
        address,
        credit_limit: 1000,
        max_jar_limit: 5,
        payment_terms_days: 0,
      });

      if (!res.success || !res.data) {
        throw new Error(res.error || "Failed to add customer.");
      }

      const newCust = res.data;
      setCustomers((prev) => [newCust, ...prev]);
      if (cachedOrdersState) {
        cachedOrdersState.customers = [newCust, ...cachedOrdersState.customers];
      }
      setShowQuickAddCustomer(false);
      setCustomerSearch("");
      setQuickCustName("");
      setQuickCustPhone("");
      setQuickCustAddress("");
      setQuickCustErrors({});
      await handleCustomerChange(newCust.id);

      addToast({
        type: "success",
        title: "Customer Created & Selected",
        message: `${newCust.contact_name} was added and selected for this order.`,
      });
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Quick Add Failed",
        message: err instanceof Error ? err.message : "Could not create customer.",
      });
    } finally {
      setIsCreatingQuickCustomer(false);
    }
  };

  const filteredCatalogProducts = React.useMemo(() => {
    return products.filter((p) => {
      const matchesCategory =
        orderCatalogCategory === "ALL" ||
        (orderCatalogCategory === "JARS" && p.is_reusable_jar) ||
        (orderCatalogCategory === "BOTTLES" &&
          !p.is_reusable_jar &&
          (p.category === "PACKAGED_WATER" || p.name.toLowerCase().includes("bottle"))) ||
        (orderCatalogCategory === "DISPENSERS" &&
          (p.category === "DISPENSER_EQUIPMENT" || p.name.toLowerCase().includes("dispenser"))) ||
        (orderCatalogCategory === "ACCESSORIES" &&
          (p.category === "CONSUMABLE" || (!p.is_reusable_jar && p.category !== "PACKAGED_WATER")));

      const q = orderCatalogSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q));

      return matchesCategory && matchesSearch;
    });
  }, [products, orderCatalogCategory, orderCatalogSearch]);

  const getProductEmoji = (p: ProductRecord) => {
    if (p.is_reusable_jar) return "💧";
    const name = p.name.toLowerCase();
    const cat = (p.category || "").toUpperCase();
    if (cat === "PACKAGED_WATER" || name.includes("bottle")) return "🍾";
    if (cat === "DISPENSERS" || name.includes("dispenser") || name.includes("tap")) return "🚰";
    return "📦";
  };

  // Instant 1-tap template fill for rapid demo or daily regular orders
  const handleInstantSampleFill = () => {
    if (customers.length > 0) {
      handleCustomerChange(customers[0].id);
    }
    if (staffList.length > 0) {
      setAssignedStaffId(staffList[0].id);
    }
    setDeliveryDate(new Date().toISOString().split("T")[0]);
    applyJarBundle(10);
    setOrderFormErrors({});
    setShowQuickAddCustomer(false);
    addToast({
      type: "success",
      title: "Fast Template Applied",
      message: "Customer, driver, today's date, and 10 jars prefilled!",
    });
  };

  // Remove a product row from cart
  const handleRemoveProductRow = (index: number) => {
    const removed = itemRows[index];
    setItemRows((prev) => prev.filter((_, idx) => idx !== index));
    if (removed) {
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[removed.product_id];
        return next;
      });
    }
  };

  // Calculated Order Totals (no GST)
  const orderSummary = React.useMemo(() => {
    let subtotal = 0;
    let totalUnits = 0;

    itemRows.forEach((row) => {
      const lineSubtotal = row.quantity * row.unit_price;
      subtotal += lineSubtotal;
      totalUnits += row.quantity;
    });

    const totalAmount = Math.round(subtotal * 100) / 100;

    return {
      subtotal: totalAmount,
      totalAmount,
      totalUnits,
    };
  }, [itemRows]);

  // Submit Order Creation
  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: {
      customer?: string;
      deliveryDate?: string;
      deliveryAddress?: string;
      items?: string;
    } = {};

    if (isOneTimeOrder) {
      if (!guestName.trim() || guestName.trim().length < 2) {
        errors.customer = "Please enter the guest name for this one-time order.";
      }
    } else if (!selectedCustomerId) {
      errors.customer = customerSearch.trim()
        ? `You typed "${customerSearch.trim()}" in search, but haven't clicked/selected a customer yet. Select one below or click "+ Add New Customer".`
        : "Please select a customer for this order.";
    }

    if (!isSelfPickup && !deliveryDate) {
      errors.deliveryDate = "Delivery date is required.";
    }

    if (!isOneTimeOrder && !isSelfPickup && deliveryAddress.trim().length < 5) {
      errors.deliveryAddress = "Enter a delivery address (at least 5 characters).";
    }

    if (itemRows.length === 0) {
      errors.items = "Please add at least 1 product to the order cart.";
    }

    if (Object.keys(errors).length > 0) {
      setOrderFormErrors(errors);
      const firstTarget = errors.customer
        ? customerSectionRef.current
        : errors.deliveryDate
          ? deliveryDateRef.current
          : errors.deliveryAddress
            ? deliveryAddressRef.current
            : itemsSectionRef.current;
      firstTarget?.scrollIntoView({ behavior: "smooth", block: "center" });
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errors)[0],
      });
      return;
    }

    setOrderFormErrors({});

    // Verify no zero or negative quantities or duplicate products
    const productSet = new Set<string>();
    for (const row of itemRows) {
      if (!row.product_id) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "All items must have a selected product.",
        });
        return;
      }
      if (row.quantity <= 0) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "Item quantity must be greater than zero.",
        });
        return;
      }
      if (row.unit_price < 0) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "Unit price cannot be negative.",
        });
        return;
      }
      if (productSet.has(row.product_id)) {
        addToast({
          type: "error",
          title: "Validation Error",
          message: "Duplicate product line detected. Combine quantities into a single row.",
        });
        return;
      }
      productSet.add(row.product_id);
    }

    if (!orderIdempotency.tryAcquire()) return;
    setIsSubmitting(true);
    try {
      let targetCustomerId = selectedCustomerId;
      let finalNotes = (isSelfPickup ? "[SELF-PICKUP] " : "") + (orderNotes.trim() || "");
      let finalAddress = deliveryAddress.trim();

      if (isOneTimeOrder) {
        const walkInRes = await getOrCreateWalkInCustomer();
        if (!walkInRes.success || !walkInRes.data) {
          throw new Error(walkInRes.error || "Could not prepare one-time walk-in order account.");
        }
        targetCustomerId = walkInRes.data.id;
        finalNotes = formatWalkInNotes({
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim() || undefined,
          userNotes: (isSelfPickup ? "Self-Pickup " : "") + (orderNotes.trim() || ""),
        });
        finalAddress = finalAddress || (isSelfPickup ? "Store Counter Pickup" : `${guestName.trim()} (Walk-In)`);
      }

      const cust = customers.find((c) => c.id === targetCustomerId);

      const payloadItems = itemRows.map((row) => {
        const prod = products.find((p) => p.id === row.product_id);
        const lineTotal = Math.round(row.quantity * row.unit_price * 100) / 100;

        return {
          product_id: row.product_id,
          product_name: prod?.name || "Product",
          quantity: row.quantity,
          unit_price: row.unit_price,
          gst_rate: 0,
          tax_amount: 0,
          total_amount: lineTotal,
          is_reusable_jar: Boolean(prod?.is_reusable_jar),
        };
      });

      const input: CreateOrderInput = {
        customer_id: targetCustomerId,
        assigned_staff_id: isSelfPickup ? null : (assignedStaffId || null),
        order_date: new Date().toISOString().split("T")[0],
        delivery_date: deliveryDate,
        delivery_address: isSelfPickup && !isOneTimeOrder
          ? "Store Counter Pickup (গ্রাহক নিজে সংগ্রহ করবেন)"
          : (finalAddress || cust?.address || "Customer Address"),
        notes: finalNotes,
        price_override_reason: null,
        idempotency_key: orderIdempotency.getKey(),
        items: payloadItems,
      };

      const res = await createOrder(input);

      if (!res.success || !res.data) {
        throw new Error(res.error || "Failed to create order.");
      }

      let savedContractCount = 0;
      if (!isOneTimeOrder && hasPriceOverride && savePriceForFutureOrders && targetCustomerId) {
        const contractResults = await Promise.all(
          overriddenRows.map((r) =>
            upsertCustomerSpecialPrice({
              customer_id: targetCustomerId,
              product_id: r.product_id,
              special_price: r.unit_price,
            })
          )
        );
        savedContractCount = contractResults.filter((cr) => cr.success).length;
      }

      const createdOrder = res.data;
      if (cust) {
        createdOrder.customer_name = cust.business_name || cust.contact_name;
        createdOrder.customer_phone = cust.phone;
      }
      const staff = staffList.find((s) => s.id === assignedStaffId);
      if (staff) {
        createdOrder.assigned_staff_name = staff.full_name;
      }

      // Optimistic update: display new order immediately without blocking
      setOrders((prev) => [createdOrder, ...prev]);
      if (cachedOrdersState) {
        cachedOrdersState.orders = [createdOrder, ...cachedOrdersState.orders];
      }

      setIsCreateModalOpen(false);
      setIsSubmitting(false);
      orderIdempotency.resetKey();
      orderIdempotency.release();

      addToast({
        type: "success",
        title: "Order Dispatched",
        message:
          savedContractCount > 0
            ? `Order #${createdOrder.order_number} created and saved ${savedContractCount} custom price(s) for future orders.`
            : `Order #${createdOrder.order_number} created successfully with ${payloadItems.length} line items.`,
      });

      // Background silent revalidation of orders list
      getOrders().then((freshRes) => {
        if (freshRes.success && freshRes.data) {
          setOrders(freshRes.data);
          if (cachedOrdersState) cachedOrdersState.orders = freshRes.data;
        }
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Order creation failed.";
      addToast({
        type: "error",
        title: "Order Creation Failed",
        message: msg,
      });
      setIsSubmitting(false);
      orderIdempotency.release();
    }
  };

  // Handle Order Cancellation
  const handleConfirmCancelOrder = async () => {
    if (!orderToCancel) return;
    setIsCancelling(true);
    try {
      const res = await cancelCustomerOrder({
        order_id: orderToCancel.id,
        reason: cancelReason.trim() || "Cancelled via operations dashboard",
      });

      if (!res.success) {
        throw new Error(res.error || "Failed to cancel order.");
      }

      addToast({
        type: "success",
        title: "Order Cancelled",
        message: `Order #${orderToCancel.order_number} has been cancelled. Reserved inventory was released and accounting reversed.`,
      });

      setOrderToCancel(null);
      setCancelReason("");
      await loadData(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to cancel order.";
      addToast({
        type: "error",
        title: "Cancellation Failed",
        message: msg,
      });
    } finally {
      setIsCancelling(false);
    }
  };

  // Direct Delivery Modal Handlers
  const openDeliverModal = (order: OrderRecord) => {
    setOrderToDeliver(order);
    setDeliverStaffId(order.assigned_staff_id || (staffList.length > 0 ? staffList[0].id : ""));

    const hasReusableJars = Boolean(order.items && order.items.some((i) => i.is_reusable_jar));
    const jarQty = order.items
      ? order.items.filter((i) => i.is_reusable_jar).reduce((sum, i) => sum + i.quantity, 0)
      : 0;
    const totalUnits = order.items && order.items.length > 0
      ? order.items.reduce((sum, i) => sum + i.quantity, 0)
      : 1;

    setDeliverQty(hasReusableJars ? jarQty : totalUnits);
    setEmptyCollected(hasReusableJars ? jarQty : 0);
    setAmountCollected(Number(order.total_amount || 0));
    setPaymentMethod("CASH");
    setDeliveryNotes("");
    setDeliverStaffError("");
  };

  const handleConfirmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderToDeliver) return;

    if (!deliverStaffId) {
      setDeliverStaffError("Please select the staff member who completed this delivery.");
      addToast({
        type: "error",
        title: "Missing Staff Member",
        message: "Please select who delivered this order.",
      });
      return;
    }
    setDeliverStaffError("");

    const hasReusableJars = Boolean(orderToDeliver.items && orderToDeliver.items.some((i) => i.is_reusable_jar));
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
      // Reassign staff if changed in delivery modal
      if (deliverStaffId && deliverStaffId !== orderToDeliver.assigned_staff_id) {
        await assignOrderStaff(orderToDeliver.id, deliverStaffId);
      }

      const res = await executeDeliveryStop({
        order_id: orderToDeliver.id,
        actual_quantity_delivered: jarsDelivered,
        empty_jars_collected: jarsCollected,
        damaged_jars_collected: 0,
        amount_collected: paymentMethod === "CREDIT" ? 0 : amountCollected,
        payment_method: paymentMethod,
        delivery_notes: deliveryNotes.trim() || undefined,
      });

      if (!res.success) {
        throw new Error(res.error || "Failed to mark order as delivered.");
      }

      // Optimistic local update
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderToDeliver.id
            ? {
                ...o,
                status: "DELIVERED",
                payment_status: paymentMethod === "CREDIT" ? "PENDING" : amountCollected >= o.total_amount ? "PAID" : "PARTIALLY_PAID",
                amount_paid: paymentMethod === "CREDIT" ? o.amount_paid : amountCollected,
                actual_quantity_delivered: deliverQty,
                empty_jars_collected: emptyCollected,
                delivered_at: new Date().toISOString(),
              }
            : o
        )
      );

      addToast({
        type: "success",
        title: "Delivery Completed! / ডেলিভারি সম্পন্ন",
        message: `Order #${orderToDeliver.order_number} marked delivered. Customer jars & dues updated.`,
      });

      setOrderToDeliver(null);
      loadData(true);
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

  // Staff Reassignment Handlers
  const openReassignModal = (order: OrderRecord) => {
    setOrderToReassign(order);
  };

  const handleExecuteReassign = async (staffId: string | null) => {
    if (!orderToReassign) return;
    setIsReassigning(true);
    try {
      const res = await assignOrderStaff(orderToReassign.id, staffId);
      if (!res.success) {
        throw new Error(res.error || "Failed to assign staff.");
      }

      const assignedStaff = staffList.find((s) => s.id === staffId);
      const staffName = assignedStaff ? assignedStaff.full_name : null;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderToReassign.id
            ? {
                ...o,
                assigned_staff_id: staffId,
                assigned_staff_name: staffName,
                status: staffId ? "ASSIGNED" : "PENDING",
              }
            : o
        )
      );

      addToast({
        type: "success",
        title: staffId ? "Staff Assigned" : "Order Unassigned",
        message: staffId
          ? `Order #${orderToReassign.order_number} assigned to ${staffName}.`
          : `Order #${orderToReassign.order_number} returned to unassigned pool.`,
      });

      setOrderToReassign(null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Staff assignment failed.";
      addToast({
        type: "error",
        title: "Assignment Failed",
        message: msg,
      });
    } finally {
      setIsReassigning(false);
    }
  };

  // Filtered Orders
  const filteredOrders = React.useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = yesterdayDate.toISOString().split("T")[0];
    const weekAgoDate = new Date();
    weekAgoDate.setDate(weekAgoDate.getDate() - 7);
    const weekAgo = weekAgoDate.toISOString().split("T")[0];
    const monthStartDate = new Date();
    const monthStart = new Date(monthStartDate.getFullYear(), monthStartDate.getMonth(), 1).toISOString().split("T")[0];

    return orders.filter((o) => {
      const walkInInfo = parseWalkInOrder(o.notes);

      // 0. One-Time Order filter
      if (showOneTimeOnly && !walkInInfo.isOneTime) return false;

      // 1. Search Query
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        o.order_number.toLowerCase().includes(q) ||
        (o.customer_name && o.customer_name.toLowerCase().includes(q)) ||
        (walkInInfo.guestName && walkInInfo.guestName.toLowerCase().includes(q)) ||
        (walkInInfo.guestPhone && walkInInfo.guestPhone.includes(q)) ||
        (o.customer_phone && o.customer_phone.includes(q)) ||
        (o.delivery_address && o.delivery_address.toLowerCase().includes(q)) ||
        (o.items && o.items.some((i) => i.product_name.toLowerCase().includes(q)));

      if (!matchesSearch) return false;

      // 2. Status Filter
      if (statusFilter === "NOT_DELIVERED") {
        if (o.status === "DELIVERED" || o.status === "CANCELLED") {
          return false;
        }
      } else if (statusFilter !== "ALL" && o.status !== statusFilter) {
        return false;
      }

      // 3. Payment Filter
      if (paymentFilter === "PAID" && o.payment_status !== "PAID") {
        return false;
      }
      if (paymentFilter === "DUE" && o.payment_status === "PAID") {
        return false;
      }

      // 4. Staff Filter
      if (staffFilter !== "ALL" && o.assigned_staff_id !== staffFilter) {
        return false;
      }

      // 5. Date Filter
      const dDate = o.delivery_date || (o.created_at ? o.created_at.split("T")[0] : "");
      if (dateFilter === "TODAY" && dDate !== today) return false;
      if (dateFilter === "YESTERDAY" && dDate !== yesterday) return false;
      if (dateFilter === "THIS_WEEK" && (dDate < weekAgo || dDate > today)) return false;
      if (dateFilter === "THIS_MONTH" && dDate < monthStart) return false;
      if (dateFilter === "CUSTOM") {
        if (customDateFrom && dDate < customDateFrom) return false;
        if (customDateTo && dDate > customDateTo) return false;
      }

      return true;
    });
  }, [orders, showOneTimeOnly, searchQuery, statusFilter, paymentFilter, staffFilter, dateFilter, customDateFrom, customDateTo]);

  // Aggregate Metrics for the Filtered View
  const filteredMetrics = React.useMemo(() => {
    let totalRevenue = 0;
    let totalJars = 0;
    let pendingCount = 0;
    let deliveredCount = 0;

    filteredOrders.forEach((o) => {
      totalRevenue += Number(o.total_amount || 0);
      if (o.status === "PENDING" || o.status === "ASSIGNED" || o.status === "OUT_FOR_DELIVERY") {
        pendingCount += 1;
      }
      if (o.status === "DELIVERED") {
        deliveredCount += 1;
      }
      if (o.items) {
        o.items.forEach((it) => {
          if (it.is_reusable_jar) {
            totalJars += Number(it.quantity || 0);
          }
        });
      }
    });

    return {
      count: filteredOrders.length,
      totalRevenue,
      totalJars,
      pendingCount,
      deliveredCount,
    };
  }, [filteredOrders]);

  // Status Tab Counts
  const statusCounts = React.useMemo(() => {
    const counts: Record<string, number> = { ALL: orders.length };
    orders.forEach((o) => {
      counts[o.status] = (counts[o.status] || 0) + 1;
    });
    return counts;
  }, [orders]);

  const canCancelOrder = (status: OrderStatus) => {
    return status !== "DELIVERED" && status !== "CANCELLED";
  };

  if (isLoading && orders.length === 0) {
    return <LoadingState fullPage message="Loading Orders & Deliveries..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center justify-between sm:block gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-2xl font-black tracking-tight text-foreground">
                Orders & Delivery
              </h1>
              <Badge variant="primary" className="hidden sm:inline-flex text-xs font-bold">
                Deliveries
              </Badge>
            </div>
            <p className="hidden sm:block text-xs sm:text-sm text-muted-foreground mt-0.5">
              Book date-wise water jar orders, assign drivers, and mark deliveries.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => openCreateModal()}
            className="sm:hidden h-8 px-3 gap-1 bg-gradient-to-r from-sky-500 to-blue-600 text-white font-bold text-xs shadow-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New Order
          </Button>
        </div>

        <div className="flex items-center gap-2 justify-between sm:justify-end">
          <div className="inline-flex items-center rounded-xl border border-border bg-muted/50 p-1 flex-1 sm:flex-none">
            <button
              type="button"
              onClick={() => setViewMode("calendar")}
              className={`flex-1 sm:flex-none justify-center px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === "calendar"
                  ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`flex-1 sm:flex-none justify-center px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                viewMode === "list"
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              All Orders ({orders.length})
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData(true)}
            disabled={isLoading}
            className="gap-1.5 text-xs font-medium h-8 px-2.5"
            aria-label="Refresh orders"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>

          <Button
            size="sm"
            onClick={() => openCreateModal()}
            className="hidden sm:inline-flex gap-2 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white font-bold shadow-sm shadow-sky-500/25 active:scale-95 transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            + New Order (নতুন অর্ডার)
          </Button>
        </div>
      </div>

      {/* Compact 4-Column Metrics Strip */}
      <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
        <div className="rounded-xl sm:rounded-2xl border border-border/80 bg-card px-2 py-2 sm:p-3 shadow-xs text-center sm:text-left">
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-muted-foreground block truncate">
            Orders
          </span>
          <div className="text-sm sm:text-2xl font-black text-foreground">
            {filteredMetrics.count}
          </div>
        </div>

        <div className="rounded-xl sm:rounded-2xl border border-border/80 bg-card px-2 py-2 sm:p-3 shadow-xs text-center sm:text-left">
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-muted-foreground block truncate">
            Value
          </span>
          <div className="text-xs sm:text-2xl font-black text-sky-500 truncate">
            {formatCurrency(filteredMetrics.totalRevenue)}
          </div>
        </div>

        <div className="rounded-xl sm:rounded-2xl border border-border/80 bg-card px-2 py-2 sm:p-3 shadow-xs text-center sm:text-left">
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-muted-foreground block truncate">
            Pending
          </span>
          <div className="text-sm sm:text-2xl font-black text-amber-500">
            {filteredMetrics.pendingCount}
          </div>
        </div>

        <div className="rounded-xl sm:rounded-2xl border border-border/80 bg-card px-2 py-2 sm:p-3 shadow-xs text-center sm:text-left">
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wide text-muted-foreground block truncate">
            Jars
          </span>
          <div className="text-sm sm:text-2xl font-black text-cyan-500">
            {filteredMetrics.totalJars}
          </div>
        </div>
      </div>

      {/* Always-Visible Compact Search & Quick Filters (works in BOTH Calendar & List views!) */}
      <div className="rounded-2xl border border-sky-200/90 dark:border-slate-700 bg-white dark:bg-card p-2.5 shadow-xs space-y-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-600 pointer-events-none" />
          <Input
            placeholder="Search person, phone, order #, address..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-14 text-xs h-10 rounded-xl border-sky-200 dark:border-slate-700"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 h-6 px-2 rounded-lg bg-sky-100 hover:bg-sky-200 text-sky-700 dark:bg-slate-800 dark:text-sky-300 text-[10px] font-black cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("ALL");
              setPaymentFilter("ALL");
            }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === "ALL" && paymentFilter === "ALL"
                ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                : "bg-sky-50 text-sky-800 border border-sky-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
            }`}
          >
            All ({orders.length})
          </button>

          <button
            type="button"
            onClick={() => setPaymentFilter(paymentFilter === "PAID" ? "ALL" : "PAID")}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
              paymentFilter === "PAID"
                ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-xs"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-slate-800 dark:text-emerald-300 dark:border-slate-700"
            }`}
          >
            Paid
          </button>

          <button
            type="button"
            onClick={() => setPaymentFilter(paymentFilter === "DUE" ? "ALL" : "DUE")}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
              paymentFilter === "DUE"
                ? "bg-gradient-to-r from-rose-500 to-red-500 text-white shadow-xs"
                : "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-slate-800 dark:text-rose-300 dark:border-slate-700"
            }`}
          >
            Unpaid
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "DELIVERED" ? "ALL" : "DELIVERED")}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === "DELIVERED"
                ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs"
                : "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-slate-800 dark:text-sky-300 dark:border-slate-700"
            }`}
          >
            Delivered
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === "NOT_DELIVERED" ? "ALL" : "NOT_DELIVERED")}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
              statusFilter === "NOT_DELIVERED"
                ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs"
                : "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-slate-800 dark:text-amber-300 dark:border-slate-700"
            }`}
          >
            Not Delivered
          </button>

          <button
            type="button"
            onClick={() => setShowOneTimeOnly((prev) => !prev)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
              showOneTimeOnly
                ? "bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-xs"
                : "bg-purple-50 text-purple-800 border border-purple-200 dark:bg-slate-800 dark:text-purple-300 dark:border-slate-700"
            }`}
          >
            One-Time
          </button>
        </div>
      </div>

      {/* Interactive Date-Wise Booking Calendar */}
      {viewMode === "calendar" && (
        <OrderBookingCalendar
          orders={filteredOrders}
          selectedDate={selectedCalendarDate}
          onSelectDate={(dateStr) => setSelectedCalendarDate(dateStr)}
          onBookForDate={(dateStr) => openCreateModal(dateStr)}
          onDeliverOrder={(order) => openDeliverModal(order)}
          onAssignOrder={(order) => openReassignModal(order)}
          onCancelOrder={(order) => setOrderToCancel(order)}
          onEditOrder={(order) => setOrderToEdit(order)}
        />
      )}

      {/* Full Filter Toolbar & All Orders List (shown in All Orders tab to avoid double scrolling on mobile) */}
      {viewMode === "list" && (
      <>
      {/* Orders Filter Toolbar */}
      <div className="rounded-2xl border border-border bg-card p-3 sm:p-4 shadow-sm space-y-3">
        {/* Row 1: Search & Driver Filter */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search customer name, phone, order #, or address..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 pr-8 text-xs h-9.5 rounded-xl bg-background"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Driver Select */}
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="h-9.5 px-3 rounded-xl border border-border bg-background text-xs font-semibold text-foreground focus:outline-none flex-1 sm:w-48"
            >
              <option value="ALL">All Drivers (সব ড্রাইভার)</option>
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name}
                </option>
              ))}
            </select>

            {/* Clear Filters Button */}
            {(searchQuery || statusFilter !== "ALL" || dateFilter !== "ALL" || paymentFilter !== "ALL" || staffFilter !== "ALL") && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("ALL");
                  setDateFilter("ALL");
                  setCustomDateFrom("");
                  setCustomDateTo("");
                  setPaymentFilter("ALL");
                  setStaffFilter("ALL");
                }}
                className="h-9.5 px-3 text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 border-rose-500/30 cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5 mr-1" />
                Reset (ফিল্টার মুছুন)
              </Button>
            )}
          </div>
        </div>

        {/* Row 2: Date Quick Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 pt-1 border-t border-border/50">
          <span className="text-[11px] font-bold text-muted-foreground mr-1 flex items-center gap-1 shrink-0">
            <CalendarDays className="h-3.5 w-3.5" /> Date:
          </span>
          {[
            { id: "ALL", label: "All Time (সব)" },
            { id: "TODAY", label: "Today (আজ)" },
            { id: "YESTERDAY", label: "Yesterday (গতকাল)" },
            { id: "THIS_WEEK", label: "This Week (৭ দিন)" },
            { id: "THIS_MONTH", label: "This Month (এই মাস)" },
            { id: "CUSTOM", label: "Custom (তারিখ)" },
          ].map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDateFilter(d.id as "ALL" | "TODAY" | "YESTERDAY" | "THIS_WEEK" | "THIS_MONTH" | "CUSTOM")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                dateFilter === d.id
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        {/* Custom Date Pickers (if CUSTOM selected) */}
        {dateFilter === "CUSTOM" && (
          <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60 flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-muted-foreground">From:</span>
              <input
                type="date"
                value={customDateFrom}
                onChange={(e) => setCustomDateFrom(e.target.value)}
                className="px-2 py-1 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-muted-foreground">To:</span>
              <input
                type="date"
                value={customDateTo}
                onChange={(e) => setCustomDateTo(e.target.value)}
                className="px-2 py-1 rounded-lg border border-border bg-background text-xs font-semibold text-foreground"
              />
            </div>
          </div>
        )}

        {/* Row 3: Status Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 pt-1 border-t border-border/50">
          <span className="text-[11px] font-bold text-muted-foreground mr-1 flex items-center gap-1 shrink-0">
            <Filter className="h-3.5 w-3.5" /> Status:
          </span>
          {[
            { id: "ALL", label: "All (সবগুলো)" },
            { id: "PENDING", label: "Pending (বাকি আছে)" },
            { id: "ASSIGNED", label: "With Driver (ড্রাইভার)" },
            { id: "OUT_FOR_DELIVERY", label: "On the Way (পথে)" },
            { id: "DELIVERED", label: "Delivered (সম্পন্ন)" },
            { id: "CANCELLED", label: "Cancelled (বাতিল)" },
          ].map((st) => (
            <button
              key={st.id}
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer ${
                statusFilter === st.id
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <span>{st.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  statusFilter === st.id
                    ? "bg-white/25 text-white font-black"
                    : "bg-background text-muted-foreground"
                }`}
              >
                {statusCounts[st.id] || 0}
              </span>
            </button>
          ))}
        </div>

        {/* Row 4: Payment Status Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1 pt-1 border-t border-border/50">
          <span className="text-[11px] font-bold text-muted-foreground mr-1 shrink-0">
            Payment (পেমেন্ট):
          </span>
          {[
            { id: "ALL", label: "All Payments (সব)" },
            { id: "PAID", label: "✓ Paid Only (পরিশোধিত)" },
            { id: "DUE", label: "⚠️ Due / Credit (বাকি)" },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPaymentFilter(p.id as "ALL" | "PAID" | "DUE")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer ${
                paymentFilter === p.id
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
      </div>

      {/* Orders List Content: Mobile Cards + Desktop Table */}
      {isLoading ? (
        <LoadingState message="Loading live orders and route dispatch status..." />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={loadData} />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No matching orders found"
          description={
            searchQuery || statusFilter !== "ALL" || dateFilter !== "ALL" || paymentFilter !== "ALL" || staffFilter !== "ALL"
              ? "No customer orders matched your active search or filters. Try resetting the filters."
              : "No orders have been dispatched yet. Click '+ New Order' to place an order."
          }
          actionLabel="Clear Filters (ফিল্টার মুছুন)"
          onAction={() => {
            setSearchQuery("");
            setStatusFilter("ALL");
            setDateFilter("ALL");
            setCustomDateFrom("");
            setCustomDateTo("");
            setPaymentFilter("ALL");
            setStaffFilter("ALL");
          }}
        />
      ) : (
        <>
          {/* Brand New High-Visibility Mobile Cards */}
          <div className="grid grid-cols-1 gap-3.5 md:hidden">
            {filteredOrders.map((o) => {
              const totalItems = o.items ? o.items.reduce((sum, it) => sum + it.quantity, 0) : 0;
              const jarUnits = o.items ? o.items.filter((it) => it.is_reusable_jar).reduce((sum, it) => sum + it.quantity, 0) : 0;
              const isDelivered = o.status === "DELIVERED";
              const isCancelled = o.status === "CANCELLED";

              return (
                <div
                  key={o.id}
                  className={`rounded-2xl border-2 border-l-4 p-4 shadow-sm transition-all space-y-3 ${
                    isDelivered
                      ? "border-emerald-300 dark:border-emerald-700 border-l-emerald-600 bg-gradient-to-br from-emerald-100/90 via-teal-50/85 to-emerald-50 dark:from-emerald-950/60 dark:via-teal-950/40 dark:to-slate-900"
                      : isCancelled
                      ? "border-rose-300 dark:border-rose-800 border-l-rose-600 bg-gradient-to-br from-rose-100/85 via-pink-50/80 to-rose-50 dark:from-rose-950/50 dark:via-pink-950/30 dark:to-slate-900 opacity-85"
                      : o.status === "ASSIGNED" || o.status === "OUT_FOR_DELIVERY"
                      ? "border-sky-300 dark:border-sky-700 border-l-sky-600 bg-gradient-to-br from-sky-100/90 via-cyan-50/85 to-blue-50 dark:from-sky-950/60 dark:via-cyan-950/40 dark:to-slate-900"
                      : "border-amber-300 dark:border-amber-700 border-l-amber-500 bg-gradient-to-br from-amber-100/95 via-yellow-50/85 to-orange-50 dark:from-amber-950/60 dark:via-orange-950/40 dark:to-slate-900"
                  }`}
                >
                  {/* Top Row: Order # + Date + Total Price */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-xs bg-muted/60 px-2 py-0.5 rounded-md border border-border text-foreground">
                          {o.order_number}
                        </span>
                        <span className="text-[11px] font-medium text-muted-foreground flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {o.delivery_date}
                        </span>
                      </div>
                      <h3 className="font-black text-sm sm:text-base text-foreground mt-1.5 leading-snug">
                        {o.customer_name || "Customer"}
                      </h3>
                    </div>

                    {/* Price & Payment Badge */}
                    <div className="text-right shrink-0">
                      <div className="text-base sm:text-lg font-black text-sky-400">
                        {formatCurrency(o.total_amount)}
                      </div>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold mt-0.5 ${
                          o.payment_status === "PAID"
                            ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10"
                            : "border-amber-500/40 text-amber-400 bg-amber-500/10"
                        }`}
                      >
                        {o.payment_status === "PAID" ? "✓ Paid (পরিশোধিত)" : "⚠️ Due (বাকি)"}
                      </Badge>
                    </div>
                  </div>

                  {/* Address & Phone */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs text-muted-foreground pt-1 border-t border-border/40">
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{o.delivery_address || "No delivery address"}</span>
                    </div>
                    {o.customer_phone && (
                      <a
                        href={`tel:${o.customer_phone}`}
                        className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300 hover:underline shrink-0"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>{o.customer_phone}</span>
                      </a>
                    )}
                  </div>

                  {/* Products / Items Ordered (High-Visibility Pills) */}
                  <div className="rounded-xl bg-muted/30 border border-border/50 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground font-semibold">
                      <span>Items Ordered ({totalItems} pcs):</span>
                      {jarUnits > 0 && (
                        <span className="text-cyan-400 font-bold flex items-center gap-1">
                          <Droplets className="h-3 w-3" /> {jarUnits} Jars
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {o.items && o.items.length > 0 ? (
                        o.items.map((it, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border ${
                              it.is_reusable_jar
                                ? "bg-blue-500/15 border-blue-500/30 text-blue-300"
                                : "bg-muted/60 border-border text-foreground"
                            }`}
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

                  {/* Driver Assignment & Delivery Status Footer */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/40">
                    {/* Driver / Staff */}
                    <div>
                      <button
                        type="button"
                        onClick={() => openReassignModal(o)}
                        className="text-xs flex items-center gap-1.5 font-semibold text-left hover:underline cursor-pointer"
                      >
                        {o.assigned_staff_name ? (
                          <span className="inline-flex items-center gap-1 text-cyan-400 font-bold">
                            <UserCheck className="h-3.5 w-3.5 shrink-0" />
                            <span>Driver: {o.assigned_staff_name}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
                            <UserCheck className="h-3.5 w-3.5 shrink-0" />
                            <span>+ Assign Driver</span>
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Status & Actions */}
                    <div className="flex items-center gap-2">
                      <Badge
                        className={`text-xs font-bold py-1 px-2.5 ${
                          isDelivered
                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                            : isCancelled
                            ? "bg-rose-500/20 text-rose-400 border border-rose-500/40"
                            : o.status === "OUT_FOR_DELIVERY"
                            ? "bg-sky-500/20 text-sky-400 border border-sky-500/40"
                            : o.status === "ASSIGNED"
                            ? "bg-indigo-500/20 text-indigo-400 border border-indigo-500/40"
                            : "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                        }`}
                      >
                        {isDelivered ? "✓ Delivered" : o.status.replace(/_/g, " ")}
                      </Badge>

                      {o.status !== "CANCELLED" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOrderToEdit(o)}
                          className="h-8 text-xs px-2.5 font-bold text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-800 hover:bg-sky-50 cursor-pointer gap-1"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      )}

                      {canCancelOrder(o.status) && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setOrderToCancel(o);
                            setCancelReason("");
                          }}
                          className="h-8 text-xs px-2 text-rose-400 border-rose-500/30 hover:bg-rose-500/10 cursor-pointer"
                        >
                          Cancel
                        </Button>
                      )}

                      {o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                        <Button
                          size="sm"
                          onClick={() => openDeliverModal(o)}
                          className="h-8 text-xs px-3 font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Deliver
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table View (hidden md:block) */}
          <Card className="border-border shadow-xs hidden md:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-muted/40 text-muted-foreground border-b border-border">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Order #</th>
                      <th className="py-3 px-4 font-semibold">Customer</th>
                      <th className="py-3 px-4 font-semibold">Delivery Date & Route</th>
                      <th className="py-3 px-4 font-semibold">Assigned Staff</th>
                      <th className="py-3 px-4 font-semibold">Products Ordered</th>
                      <th className="py-3 px-4 font-semibold text-right">Invoiced Total</th>
                      <th className="py-3 px-4 font-semibold text-center">Delivery Status</th>
                      <th className="py-3 px-4 font-semibold text-center">Payment</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-foreground whitespace-nowrap">
                          {o.order_number}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-foreground block">
                            {o.customer_name || "Customer"}
                          </span>
                          <span className="text-[11px] text-muted-foreground">{o.customer_phone}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-semibold text-foreground block">{o.delivery_date}</span>
                          <span
                            className="text-[11px] text-muted-foreground truncate block max-w-xs"
                            title={o.delivery_address}
                          >
                            {o.delivery_address}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openReassignModal(o)}
                            className="text-xs hover:underline flex items-center gap-1.5 cursor-pointer text-left"
                            title="Click to assign or change staff"
                          >
                            {o.assigned_staff_name ? (
                              <span className="font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1">
                                <UserCheck className="h-3.5 w-3.5" />
                                {o.assigned_staff_name}
                              </span>
                            ) : (
                              <Badge
                                variant="outline"
                                className="text-[10px] py-0 text-amber-600 border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20"
                              >
                                + Assign Staff
                              </Badge>
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="space-y-0.5">
                            {o.items && o.items.length > 0 ? (
                              o.items.map((i, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center gap-1.5 text-[11px] text-foreground font-medium"
                                >
                                  <span className="inline-block w-6 text-right font-bold text-primary">
                                    {i.quantity}×
                                  </span>
                                  <span className="truncate">{i.product_name}</span>
                                </div>
                              ))
                            ) : (
                              <span className="text-muted-foreground italic">No item details</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-extrabold text-foreground whitespace-nowrap">
                          {formatCurrency(o.total_amount)}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {o.status === "DELIVERED" ? (
                            <Badge variant="success" className="text-[10px] py-0">
                              Delivered
                            </Badge>
                          ) : o.status === "PARTIALLY_DELIVERED" ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] py-0 text-amber-500 border-amber-500/30"
                            >
                              Partially Delivered
                            </Badge>
                          ) : o.status === "OUT_FOR_DELIVERY" ? (
                            <Badge variant="primary" className="text-[10px] py-0">
                              Out on Route
                            </Badge>
                          ) : o.status === "ASSIGNED" ? (
                            <Badge variant="secondary" className="text-[10px] py-0">
                              Assigned
                            </Badge>
                          ) : o.status === "CANCELLED" ? (
                            <Badge variant="destructive" className="text-[10px] py-0">
                              Cancelled
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] py-0">
                              Pending
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {o.payment_status === "PAID" ? (
                            <Badge
                              variant="outline"
                              className="text-[10px] py-0 text-emerald-500 border-emerald-500/30 font-semibold"
                            >
                              Paid
                            </Badge>
                          ) : o.payment_status === "PARTIALLY_PAID" ? (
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
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {o.status !== "CANCELLED" && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setOrderToEdit(o)}
                                className="h-7 px-2 text-[11px] gap-1 font-bold text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-800 hover:bg-sky-50 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                                Edit
                              </Button>
                            )}
                            {o.status !== "DELIVERED" && o.status !== "CANCELLED" && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() => openDeliverModal(o)}
                                className="h-7 px-2.5 text-[11px] font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-xs"
                              >
                                <CheckCircle2 className="h-3 w-3 mr-1" />
                                Deliver
                              </Button>
                            )}
                            {canCancelOrder(o.status) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setOrderToCancel(o);
                                  setCancelReason("");
                                }}
                                className="h-7 px-2 text-[11px] gap-1 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/20 border-rose-200 dark:border-rose-900/40"
                              >
                                <Ban className="h-3 w-3" />
                                Cancel
                              </Button>
                            )}
                            {o.status === "DELIVERED" && (
                              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Done
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
      </>
      )}

      {/* Rapid POS-Style Order Creator Modal */}
      <Dialog
        isOpen={isCreateModalOpen}
        onClose={() => !isSubmitting && setIsCreateModalOpen(false)}
        className="max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden"
      >
        <div className="flex flex-col h-full max-h-[92vh]">
          {/* Modal Header */}
          <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border bg-gradient-to-r from-sky-500/10 via-blue-500/10 to-indigo-500/10 dark:from-sky-950/40 dark:via-blue-950/30 dark:to-indigo-950/40 shrink-0">
            <div>
              <h3 className="font-black text-base sm:text-lg text-foreground flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-sky-500" />
                <span>New Customer Order (নতুন অর্ডার তৈরি করুন)</span>
              </h3>
              <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
                POS-Style Rapid Order Creator • Zero Typing Required
              </p>
            </div>
            <div className="flex items-center gap-2 pr-10">
              <button
                type="button"
                onClick={handleInstantSampleFill}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-amber-500 text-slate-950 hover:bg-amber-400 active:scale-95 transition-all shadow-xs cursor-pointer"
                title="Prepopulates customer, driver, today's date, and 10 jars instantly"
              >
                <Zap className="h-3.5 w-3.5 fill-slate-950" />
                <span>⚡ 1-Tap Fast Fill</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleCreateOrder} noValidate className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {/* 1. CUSTOMER & DISPATCH ROUTE SECTION */}
            <div
              ref={customerSectionRef}
              className={`p-4 rounded-2xl bg-card border-2 space-y-3.5 shadow-xs transition-colors ${
                orderFormErrors.customer
                  ? "border-red-500 ring-2 ring-red-500/20 bg-red-50/30 dark:bg-red-950/15"
                  : "border-border"
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Users className={`h-4 w-4 ${orderFormErrors.customer ? "text-red-500" : isOneTimeOrder ? "text-amber-500" : "text-sky-500"}`} />
                  <span>
                    {isOneTimeOrder
                      ? "1. One-Time Walk-In Guest (একবারের অর্ডার) *"
                      : "1. Select Customer (কাস্টমার নির্বাচন করুন) *"}
                  </span>
                </label>

                <div className="flex items-center gap-2">
                  {/* Regular vs One-Time Toggle */}
                  <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setIsOneTimeOrder(false);
                        setOrderFormErrors((p) => ({ ...p, customer: undefined }));
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                        !isOneTimeOrder
                          ? "bg-sky-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      Regular
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsOneTimeOrder(true);
                        setSelectedCustomerId("");
                        setShowQuickAddCustomer(false);
                        setOrderFormErrors((p) => ({ ...p, customer: undefined, deliveryAddress: undefined }));
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                        isOneTimeOrder
                          ? "bg-amber-500 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      One-Time
                    </button>
                  </div>

                  {!isOneTimeOrder && !selectedCustomer && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowQuickAddCustomer((prev) => !prev);
                        if (!showQuickAddCustomer && customerSearch.trim()) {
                          setQuickCustName(customerSearch.trim());
                        }
                        setQuickCustErrors({});
                      }}
                      className="text-[11px] font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      {showQuickAddCustomer ? "Back to Search" : "+ Add New"}
                    </button>
                  )}
                  {!isOneTimeOrder && selectedCustomer && (
                    <button
                      type="button"
                      onClick={() => handleCustomerChange("")}
                      className="text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 cursor-pointer"
                    >
                      Change
                    </button>
                  )}
                </div>
              </div>

              {orderFormErrors.customer && (isOneTimeOrder || !selectedCustomer) && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{orderFormErrors.customer}</span>
                </div>
              )}

              {isOneTimeOrder ? (
                <div className="rounded-2xl border-2 border-amber-300 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 space-y-3">
                  <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                    No customer account will be created. Payment can stay <strong>Unpaid</strong> and be collected 1–2 days later from <strong>Orders → One-Time</strong>.
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Guest Name (নাম) *"
                      placeholder="e.g. Raju – Event / Shop"
                      value={guestName}
                      onChange={(e) => {
                        setGuestName(e.target.value);
                        if (e.target.value.trim().length >= 2) {
                          setOrderFormErrors((p) => ({ ...p, customer: undefined }));
                        }
                      }}
                      required
                    />
                    <Input
                      label="Phone (Optional)"
                      placeholder="e.g. 9876543210"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                    />
                  </div>
                </div>
              ) : selectedCustomer ? (
                /* Selected Customer Banner */
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-sky-500/10 to-blue-500/10 border-2 border-sky-400/40 dark:border-sky-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm text-foreground">{selectedCustomer.contact_name}</span>
                      {selectedCustomer.customer_type === "B2B" && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-extrabold border border-indigo-500/30">
                          B2B Business
                        </span>
                      )}
                      <span className="text-xs font-mono text-muted-foreground">• {selectedCustomer.phone}</span>
                    </div>
                    {selectedCustomer.business_name && (
                      <div className="text-xs font-semibold text-muted-foreground">{selectedCustomer.business_name}</div>
                    )}
                    <div className="text-xs text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-3 w-3 shrink-0 text-sky-500" />
                      <span className="truncate max-w-sm">{selectedCustomer.address || "No address on file"}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="p-2.5 rounded-xl bg-card border border-border text-center min-w-[120px] shadow-xs">
                      <span className="text-[10px] text-sky-600 dark:text-sky-400 uppercase block font-black flex items-center justify-center gap-1">
                        <Droplets className="h-3 w-3" />
                        Jars at House
                      </span>
                      <span className="text-base font-black text-foreground">
                        {(selectedCustomer.total_full_jars_holding || 0) + (selectedCustomer.total_empty_jars_holding || 0)} jars
                      </span>
                      <span className="text-[9px] text-muted-foreground font-semibold block">
                        {selectedCustomer.total_full_jars_holding || 0} full • {selectedCustomer.total_empty_jars_holding || 0} empty
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-card border border-border text-center min-w-[100px] shadow-xs">
                      <span className="text-[10px] text-muted-foreground uppercase block font-semibold">Current Due</span>
                      <span className={`text-base font-black ${Number(selectedCustomer.current_balance) > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`}>
                        ₹{selectedCustomer.current_balance || 0}
                      </span>
                      <span className="text-[9px] text-muted-foreground font-semibold block">
                        {Number(selectedCustomer.current_balance) > 0 ? "Pending Due" : "All Clear"}
                      </span>
                    </div>
                  </div>
                </div>
              ) : showQuickAddCustomer ? (
                /* Inline Quick Add Customer */
                <div className="p-3.5 rounded-xl bg-sky-500/5 border border-sky-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">
                      Quick Register New Customer (নতুন কাস্টমার যোগ করুন)
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <Input
                      placeholder="Customer Name *"
                      value={quickCustName}
                      onChange={(e) => {
                        setQuickCustName(e.target.value);
                        if (quickCustErrors.name) setQuickCustErrors((p) => ({ ...p, name: undefined }));
                      }}
                      error={quickCustErrors.name}
                      className="text-xs h-9"
                    />
                    <Input
                      placeholder="Phone Number (min 6 digits) *"
                      value={quickCustPhone}
                      onChange={(e) => {
                        setQuickCustPhone(e.target.value);
                        if (quickCustErrors.phone) setQuickCustErrors((p) => ({ ...p, phone: undefined }));
                      }}
                      error={quickCustErrors.phone}
                      className="text-xs h-9"
                    />
                  </div>
                  <Input
                    placeholder="Delivery Address (street, building, floor) *"
                    value={quickCustAddress}
                    onChange={(e) => {
                      setQuickCustAddress(e.target.value);
                      if (quickCustErrors.address) setQuickCustErrors((p) => ({ ...p, address: undefined }));
                    }}
                    error={quickCustErrors.address}
                    className="text-xs h-9"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowQuickAddCustomer(false)}
                      disabled={isCreatingQuickCustomer}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleQuickAddCustomer}
                      disabled={isCreatingQuickCustomer}
                      className="bg-sky-600 hover:bg-sky-500 text-white font-bold"
                    >
                      {isCreatingQuickCustomer ? "Saving..." : "Save & Select Customer"}
                    </Button>
                  </div>
                </div>
              ) : (
                /* Modern Vibrant Searchable Customer Picker */
                <div className="rounded-2xl border border-sky-200/80 dark:border-sky-800/60 bg-gradient-to-br from-sky-50/70 via-white to-indigo-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30 p-3 space-y-2.5 shadow-xs">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-sky-500" />
                      <Input
                        placeholder="Search name, phone, or shop..."
                        value={customerSearch}
                        onChange={(e) => setCustomerSearch(e.target.value)}
                        error={orderFormErrors.customer ? " " : undefined}
                        className="pl-9 pr-8 text-xs h-9 bg-background border-sky-200 dark:border-sky-800/60 rounded-xl shadow-xs"
                      />
                      {customerSearch && (
                        <button
                          type="button"
                          onClick={() => setCustomerSearch("")}
                          aria-label="Clear customer search"
                          className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setQuickCustName(customerSearch.trim());
                        setQuickCustPhone("");
                        setQuickCustAddress("");
                        setQuickCustErrors({});
                        setShowQuickAddCustomer(true);
                      }}
                      className="h-9 px-3 rounded-xl text-xs font-extrabold bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white shadow-xs shrink-0 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      New
                    </Button>
                  </div>

                  {isSearchingCustomers ? (
                    <div className="text-[11px] font-medium text-sky-600 dark:text-sky-400 py-3 text-center">
                      Searching customers...
                    </div>
                  ) : filteredCustomers.length > 0 ? (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                      {filteredCustomers.map((c, idx) => {
                        const displayName = c.contact_name || c.business_name || "Customer";
                        const initials = displayName
                          .split(" ")
                          .filter(Boolean)
                          .slice(0, 2)
                          .map((w) => w[0]?.toUpperCase() || "")
                          .join("") || "C";
                        const jarsHeld = (c.total_full_jars_holding || 0) + (c.total_empty_jars_holding || 0);
                        const hasDue = Number(c.current_balance) > 0;
                        const avatarGradients = [
                          "from-sky-500 to-cyan-500",
                          "from-violet-500 to-fuchsia-500",
                          "from-emerald-500 to-teal-500",
                          "from-amber-500 to-orange-500",
                          "from-rose-500 to-pink-500",
                          "from-indigo-500 to-blue-600",
                        ];
                        const avatarColor = avatarGradients[idx % avatarGradients.length];

                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => handleCustomerChange(c.id)}
                            className="w-full p-2.5 rounded-xl bg-background/95 hover:bg-sky-500/10 dark:hover:bg-sky-950/50 border border-border/80 hover:border-sky-400 transition-all flex items-center justify-between gap-2.5 text-left shadow-xs active:scale-[0.99] cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`h-9 w-9 rounded-xl bg-gradient-to-br ${avatarColor} text-white font-black text-xs flex items-center justify-center shrink-0 shadow-xs`}
                              >
                                {initials}
                              </div>
                              <div className="min-w-0">
                                <div className="font-extrabold text-xs text-foreground truncate flex items-center gap-1.5">
                                  <span className="truncate">{displayName}</span>
                                  <span
                                    className={`text-[9px] px-1.5 py-0.2 rounded-full font-extrabold shrink-0 ${
                                      c.customer_type === "B2B"
                                        ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                        : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                    }`}
                                  >
                                    {c.customer_type === "B2B" ? "B2B" : "Home"}
                                  </span>
                                </div>
                                <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                                  {c.phone || "No phone"}
                                  {c.address ? ` • ${c.address}` : ""}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 flex flex-col items-end gap-1">
                              <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
                                💧 {jarsHeld} jars
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                                  hasDue
                                    ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                }`}
                              >
                                {hasDue ? `Due ₹${c.current_balance}` : "All Clear"}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/5 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">
                        {customerSearch.trim()
                          ? `No customer found matching "${customerSearch.trim()}".`
                          : "No customers added yet. Tap '+ New' above to add one."}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Delivery Mode & Staff Assignment */}
              <div className="pt-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Mode Selector */}
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-foreground">
                    Delivery Mode (ডেলিভারি মাধ্যম):
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelfPickup(false);
                        if (selectedCustomer) {
                          setDeliveryAddress(selectedCustomer.address || "");
                        }
                      }}
                      className={`p-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                        !isSelfPickup
                          ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white border-sky-400 shadow-sm"
                          : "bg-card text-muted-foreground border-border hover:bg-muted"
                      }`}
                    >
                      <Truck className="h-4 w-4" />
                      <span>🚚 Route Delivery (ডেলিভারি)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelfPickup(true);
                        setAssignedStaffId("");
                        setDeliveryAddress("Store Counter Pickup (গ্রাহক নিজে সংগ্রহ করবেন)");
                        setOrderFormErrors((p) => ({
                          ...p,
                          deliveryDate: undefined,
                          deliveryAddress: undefined,
                        }));
                      }}
                      className={`p-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                        isSelfPickup
                          ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-400 shadow-sm"
                          : "bg-card text-muted-foreground border-border hover:bg-muted"
                      }`}
                    >
                      <Store className="h-4 w-4" />
                      <span>🏪 Counter Self-Pickup (নিজে নিবেন)</span>
                    </button>
                  </div>
                </div>

                {!isSelfPickup ? (
                  <>
                    {/* Staff Assignment */}
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-semibold text-foreground">
                        Assign Staff / Driver (ডেলিভারি স্টাফ):
                      </label>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setAssignedStaffId("")}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            !assignedStaffId
                              ? "bg-slate-800 text-white border-slate-700 shadow-xs"
                              : "bg-card text-muted-foreground border-border hover:bg-muted"
                          }`}
                        >
                          👤 Unassigned / Later (পরে দিবে)
                        </button>
                        {staffList.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setAssignedStaffId(s.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
                              assignedStaffId === s.id
                                ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white border-sky-400 shadow-sm"
                                : "bg-card text-foreground border-border hover:bg-sky-50 dark:hover:bg-slate-800"
                            }`}
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            <span>{s.full_name}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Delivery Target Date */}
                    <div ref={deliveryDateRef} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-foreground">
                          Delivery Date (তারিখ) *
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryDate(new Date().toISOString().split("T")[0]);
                              setOrderFormErrors((p) => ({ ...p, deliveryDate: undefined }));
                            }}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted hover:bg-muted/80 text-foreground cursor-pointer"
                          >
                            Today
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const d = new Date();
                              d.setDate(d.getDate() + 1);
                              setDeliveryDate(d.toISOString().split("T")[0]);
                              setOrderFormErrors((p) => ({ ...p, deliveryDate: undefined }));
                            }}
                            className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted hover:bg-muted/80 text-foreground cursor-pointer"
                          >
                            Tomorrow
                          </button>
                        </div>
                      </div>
                      <Input
                        type="date"
                        value={deliveryDate}
                        onChange={(e) => {
                          setDeliveryDate(e.target.value);
                          if (e.target.value) setOrderFormErrors((p) => ({ ...p, deliveryDate: undefined }));
                        }}
                        error={orderFormErrors.deliveryDate}
                        className="text-xs font-semibold"
                      />
                    </div>

                    {/* Delivery Address */}
                    <div ref={deliveryAddressRef} className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Delivery Address (ঠিকানা) *
                      </label>
                      <Input
                        value={deliveryAddress}
                        onChange={(e) => {
                          setDeliveryAddress(e.target.value);
                          if (e.target.value.trim().length >= 5) {
                            setOrderFormErrors((p) => ({ ...p, deliveryAddress: undefined }));
                          }
                        }}
                        error={orderFormErrors.deliveryAddress}
                        placeholder="Street, floor, unit # or landmark"
                        className="text-xs"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-xs font-medium flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    <span>Customer will self-collect directly from the godown/store counter. No staff or delivery vehicle assigned.</span>
                  </div>
                )}
              </div>
            </div>

            {/* 2. POS PRODUCT CATALOG (Big Visual Cards Grid) */}
            <div className="p-4 rounded-2xl bg-card border-2 border-border space-y-3.5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                    <Package className="h-4 w-4 text-sky-500" />
                    <span>2. Select Products (পণ্য নির্বাচন করুন)</span>
                  </h4>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Tap product cards or preset buttons to add items instantly
                  </p>
                </div>

                {/* Search in Catalog */}
                <div className="w-full sm:w-56">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Filter products..."
                      value={orderCatalogSearch}
                      onChange={(e) => setOrderCatalogSearch(e.target.value)}
                      className="pl-8 text-xs h-7.5"
                    />
                  </div>
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                {[
                  { id: "ALL", label: "🌟 All Items" },
                  { id: "JARS", label: "💧 20L Water Jars" },
                  { id: "BOTTLES", label: "🍾 Packaged Bottles" },
                  { id: "DISPENSERS", label: "🚰 Dispensers" },
                  { id: "ACCESSORIES", label: "📦 Accessories" },
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setOrderCatalogCategory(cat.id)}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                      orderCatalogCategory === cat.id
                        ? "bg-sky-500 text-white shadow-xs"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Product Cards Grid */}
              {filteredCatalogProducts.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-border text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {orderCatalogSearch.trim()
                      ? `No products matched "${orderCatalogSearch.trim()}" in the selected category.`
                      : "No active products found in this category."}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    {orderCatalogCategory !== "ALL" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setOrderCatalogCategory("ALL")}
                        className="h-7 text-xs"
                      >
                        Show All Categories
                      </Button>
                    )}
                    {orderCatalogSearch.trim() && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setOrderCatalogSearch("")}
                        className="h-7 text-xs"
                      >
                        Clear Product Search
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {filteredCatalogProducts.map((p, idx) => {
                  const qty = getProductQty(p.id);
                  const isSelected = qty > 0;

                  // Rich vibrant gradient palette so every SKU card pops visually
                  const SKU_GRADIENTS = [
                    "from-sky-500 via-blue-500 to-cyan-500 shadow-sky-500/25",
                    "from-emerald-500 via-teal-500 to-cyan-600 shadow-emerald-500/25",
                    "from-violet-500 via-purple-500 to-fuchsia-500 shadow-violet-500/25",
                    "from-amber-500 via-orange-500 to-rose-500 shadow-orange-500/25",
                    "from-rose-500 via-pink-500 to-fuchsia-500 shadow-rose-500/25",
                    "from-indigo-500 via-blue-600 to-sky-500 shadow-indigo-500/25",
                  ];
                  const tileGradient = SKU_GRADIENTS[idx % SKU_GRADIENTS.length];

                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (!isSelected) addProductQtyDelta(p, 1);
                      }}
                      className={`relative aspect-square p-2.5 rounded-2xl bg-gradient-to-br ${tileGradient} text-white transition-all flex flex-col justify-between select-none shadow-md ${
                        isSelected
                          ? "ring-4 ring-white dark:ring-sky-300 ring-offset-2 ring-offset-background scale-[1.02] shadow-xl"
                          : "border border-white/25 cursor-pointer active:scale-95 hover:brightness-105"
                      }`}
                    >
                      {/* Top row: frosted emoji + qty pill */}
                      <div className="flex items-start justify-between gap-1">
                        <span className="h-9 w-9 rounded-xl bg-white/25 backdrop-blur-xs flex items-center justify-center text-xl shadow-xs">
                          {getProductEmoji(p)}
                        </span>
                        {isSelected ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-white text-slate-900 shadow-sm">
                            {qty}×
                          </span>
                        ) : (
                          <span className="h-6 w-6 rounded-full bg-white/25 backdrop-blur-xs flex items-center justify-center text-white">
                            <Plus className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        )}
                      </div>

                      {/* Middle: SKU Name & Code (NO price on tile) */}
                      <div className="my-auto py-1">
                        <div className="font-black text-xs sm:text-[13px] leading-tight text-white drop-shadow-xs line-clamp-2">
                          {p.name}
                        </div>
                        <div className="text-[9px] font-mono text-white/85 truncate mt-0.5">
                          {p.sku}
                        </div>
                      </div>

                      {/* Bottom: frosted stepper if selected, else Tap to Add pill */}
                      {isSelected ? (
                        <div
                          className="flex items-center justify-between bg-white/25 backdrop-blur-xs border border-white/30 rounded-xl p-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => addProductQtyDelta(p, -1)}
                            className="h-6 w-6 rounded-lg bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center font-black cursor-pointer active:scale-95"
                          >
                            <Minus className="h-3 w-3 stroke-[3]" />
                          </button>
                          <span className="font-black text-xs text-white">{qty}</span>
                          <button
                            type="button"
                            onClick={() => addProductQtyDelta(p, 1)}
                            className="h-6 w-6 rounded-lg bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center font-black cursor-pointer active:scale-95"
                          >
                            <Plus className="h-3 w-3 stroke-[3]" />
                          </button>
                        </div>
                      ) : (
                        <div className="text-[10px] font-extrabold text-center py-1 rounded-xl bg-white/20 backdrop-blur-xs text-white border border-white/25">
                          + Tap to add
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              )}
            </div>

            {/* 3. ORDER CART SUMMARY & LINE ITEMS */}
            <div
              ref={itemsSectionRef}
              className={`p-4 rounded-2xl bg-card border-2 space-y-3.5 shadow-xs transition-colors ${
                orderFormErrors.items
                  ? "border-red-500 ring-2 ring-red-500/20 bg-red-50/30 dark:bg-red-950/15"
                  : "border-border"
              }`}
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-foreground flex items-center gap-1.5">
                  <Receipt className={`h-4 w-4 ${orderFormErrors.items ? "text-red-500" : "text-emerald-500"}`} />
                  <span>3. Order Items Cart (নির্বাচিত পণ্যের তালিকা — {itemRows.length}) *</span>
                </h4>
                {itemRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setItemRows([]);
                      setPriceDrafts({});
                      setSavePriceForFutureOrders(false);
                    }}
                    className="text-[11px] font-bold text-rose-600 hover:text-rose-700 dark:text-rose-400 cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {itemRows.length === 0 ? (
                <div
                  className={`p-6 rounded-xl border border-dashed text-center text-xs italic ${
                    orderFormErrors.items
                      ? "border-red-500 bg-red-500/10 text-red-600 dark:text-red-400 font-semibold not-italic"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  {orderFormErrors.items || "No items in cart yet. Tap on any product card above to add items."}
                </div>
              ) : (
                <div className="space-y-2">
                  {itemRows.map((row, idx) => {
                    const prod = products.find((p) => p.id === row.product_id);
                    const lineTotal = row.quantity * row.unit_price;
                    const isPriceEdited = Math.abs(row.unit_price - row.base_unit_price) > 0.001;

                    return (
                      <div
                        key={row.product_id}
                        className="p-3 rounded-xl bg-muted/40 dark:bg-slate-900 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="text-xl shrink-0">{prod ? getProductEmoji(prod) : "📦"}</span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="font-black text-xs sm:text-sm text-foreground truncate">
                              {prod?.name || "Product"}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap">
                              <div className="inline-flex items-center gap-1 bg-background border border-border rounded-lg px-2 py-0.5 focus-within:ring-2 focus-within:ring-sky-500">
                                <span className="text-[11px] font-bold text-muted-foreground">₹</span>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={priceDrafts[row.product_id] ?? String(row.unit_price)}
                                  onChange={(e) => updateItemRowPrice(row.product_id, e.target.value)}
                                  aria-label={`Unit price for ${prod?.name || "product"}`}
                                  className="w-16 text-xs font-black text-foreground bg-transparent focus:outline-none"
                                />
                                <span className="text-[10px] text-muted-foreground">/ unit</span>
                              </div>

                              {isPriceEdited && (
                                <button
                                  type="button"
                                  onClick={() => resetItemRowPrice(row.product_id)}
                                  className="text-[10px] font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                                  title="Restore standard/contract price"
                                >
                                  Std ₹{row.base_unit_price} • Reset
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          {/* Stepper */}
                          <div className="flex items-center gap-1 bg-card dark:bg-slate-950 border border-border rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (prod) addProductQtyDelta(prod, -1);
                              }}
                              className="h-7 w-7 rounded bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-bold text-xs active:scale-95 cursor-pointer"
                            >
                              -
                            </button>
                            <span className="w-8 text-center font-black text-xs text-foreground">
                              {row.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (prod) addProductQtyDelta(prod, 1);
                              }}
                              className="h-7 w-7 rounded bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center font-bold text-xs active:scale-95 cursor-pointer"
                            >
                              +
                            </button>
                          </div>

                          {/* Line Total */}
                          <div className="text-right min-w-[70px]">
                            <span className="font-black text-xs sm:text-sm text-foreground block">
                              ₹{Math.round(lineTotal * 100) / 100}
                            </span>
                          </div>

                          {/* Remove */}
                          <button
                            type="button"
                            onClick={() => handleRemoveProductRow(idx)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Save Modified Price For Future Orders */}
              {hasPriceOverride && (
                <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/5">
                  <label className="flex items-start gap-2.5 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={savePriceForFutureOrders}
                      onChange={(e) => setSavePriceForFutureOrders(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
                    />
                    <span>
                      <strong className="text-foreground block">
                        Save modified price(s) for this customer&apos;s future orders
                      </strong>
                      <span className="text-[11px] text-muted-foreground">
                        Automatically updates this customer&apos;s Special Price contract so future orders default to this rate.
                      </span>
                    </span>
                  </label>
                </div>
              )}

              {/* Delivery Notes */}
              <div className="space-y-1.5 pt-2 border-t border-border">
                <label className="text-xs font-semibold text-foreground">
                  Gate / Delivery Notes (ঐচ্ছিক মন্তব্য)
                </label>
                <Input
                  placeholder="e.g. Ring bell at 2nd floor, empty jars kept near gate"
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  className="text-xs"
                />
                <div className="flex items-center gap-1.5 flex-wrap pt-1">
                  {[
                    "Empty jars ready at gate",
                    "Call before delivery",
                    "Leave at reception",
                    "Collect cash on delivery",
                  ].map((presetNote) => (
                    <button
                      key={presetNote}
                      type="button"
                      onClick={() => setOrderNotes(presetNote)}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-muted hover:bg-muted/80 text-muted-foreground cursor-pointer"
                    >
                      + {presetNote}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. BILL SUMMARY CARD */}
            <div className="rounded-2xl bg-gradient-to-r from-slate-900 to-slate-950 text-white p-4 space-y-2 border border-slate-800 shadow-md">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Total Items:</span>
                <span className="font-bold text-white">{orderSummary.totalUnits} units</span>
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Subtotal:</span>
                <span className="font-medium text-white">{formatCurrency(orderSummary.subtotal)}</span>
              </div>
              <div className="flex justify-between text-base sm:text-lg font-black text-white pt-2 border-t border-slate-800">
                <span>Grand Total:</span>
                <span className="text-emerald-400">{formatCurrency(orderSummary.totalAmount)}</span>
              </div>
            </div>

            {/* Modal Bottom Sticky Bar */}
            <div className="sticky bottom-0 bg-background/95 backdrop-blur-md pt-3 pb-1 border-t border-border space-y-2">
              {Object.values(orderFormErrors).some(Boolean) && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Please fill the fields highlighted in red above before dispatching.</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCreateModalOpen(false)}
                  disabled={isSubmitting}
                  className="font-bold"
                >
                  Cancel
                </Button>

                <Button
                  type="submit"
                  size="lg"
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-initial bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-500 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
                >
                  {isSubmitting
                    ? "Dispatching Order..."
                    : `🚀 Confirm & Dispatch Order (অর্ডার নিশ্চিত করুন) — ${formatCurrency(orderSummary.totalAmount)}`}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </Dialog>

      {/* Cancellation Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(orderToCancel)}
        onClose={() => !isCancelling && setOrderToCancel(null)}
        onConfirm={handleConfirmCancelOrder}
        title="Cancel Customer Order"
        description=""
        confirmLabel={isCancelling ? "Cancelling..." : "Confirm Order Cancellation"}
        cancelLabel="Keep Order"
        variant="destructive"
        isLoading={isCancelling}
      >
        {orderToCancel && (
          <div className="space-y-3 mt-2 text-xs">
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-foreground space-y-1">
              <div className="font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4" />
                Inventory & Accounting Impact Notice
              </div>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                Cancelling order <strong className="text-foreground">#{orderToCancel.order_number}</strong> for{" "}
                <strong className="text-foreground">{orderToCancel.customer_name}</strong> will:
              </p>
              <ul className="list-disc pl-4 text-muted-foreground text-[11px] space-y-0.5">
                <li>
                  Atomically release all undelivered reserved inventory items back to active warehouse
                  stock.
                </li>
                <li>
                  Cancel unexecuted delivery stops and invalidate associated route manifests.
                </li>
                <li>
                  Generate audited double-entry General Ledger reversals for uncollected A/R balance.
                </li>
              </ul>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Cancellation Reason (Optional)
              </label>
              <Input
                placeholder="e.g. Customer cancelled via phone call, wrong address"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
        )}
      </ConfirmDialog>

      {/* DIRECT DELIVERY EXECUTION MODAL */}
      <Dialog
        isOpen={Boolean(orderToDeliver)}
        onClose={() => !isDelivering && setOrderToDeliver(null)}
        className="max-w-md"
      >
        {orderToDeliver && (
          <form onSubmit={handleConfirmDelivery} noValidate className="p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                  Mark Order Delivered (ডেলিভারি সম্পন্ন)
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Order #{orderToDeliver.order_number} • {orderToDeliver.customer_name}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {/* Customer & Address Details */}
              <div className="p-3 rounded-xl bg-muted/40 border border-border text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Customer:</span>
                  <span className="font-bold text-foreground">{orderToDeliver.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Phone:</span>
                  <span className="font-mono text-foreground">{orderToDeliver.customer_phone || "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Address:</span>
                  <span className="text-foreground text-right max-w-[200px] truncate">{orderToDeliver.delivery_address}</span>
                </div>
              </div>

              {/* Staff Who Delivered */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Delivered by Staff *
                </label>
                <select
                  value={deliverStaffId}
                  onChange={(e) => {
                    setDeliverStaffId(e.target.value);
                    if (e.target.value) setDeliverStaffError("");
                  }}
                  aria-invalid={Boolean(deliverStaffError)}
                  className={`w-full rounded-lg border bg-background p-2 text-xs text-foreground font-semibold ${
                    deliverStaffError
                      ? "border-red-500 ring-1 ring-red-500/30 bg-red-50/40 dark:bg-red-950/20"
                      : "border-border"
                  }`}
                >
                  <option value="">-- Choose Staff Member --</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
                {deliverStaffError && (
                  <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {deliverStaffError}
                  </p>
                )}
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
                  <div className={`grid gap-3.5 ${hasReusableJars ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                    {/* Jars Delivered */}
                    {hasReusableJars && (
                      <div className="p-3 rounded-2xl bg-sky-50/50 dark:bg-sky-950/20 border-2 border-sky-200 dark:border-sky-800/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                            <span className="text-base">💧</span>
                            <span>Jars Delivered *</span>
                          </label>
                          <span className="text-[10px] text-sky-700 dark:text-sky-300 font-bold">জার দিয়েছেন</span>
                        </div>

                        <div className="flex items-center justify-between bg-card dark:bg-slate-900 border border-sky-300 dark:border-sky-800 rounded-xl p-1 shadow-xs">
                          <button
                            type="button"
                            onClick={() => setDeliverQty(Math.max(0, deliverQty - 1))}
                            className="h-9 w-9 rounded-lg bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer"
                          >
                            -
                          </button>
                          <div className="text-center">
                            <span className="text-lg font-black text-foreground">{deliverQty}</span>
                            <span className="text-[10px] text-muted-foreground block -mt-1">Jars (জার)</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeliverQty(deliverQty + 1)}
                            className="h-9 w-9 rounded-lg bg-sky-500 hover:bg-sky-600 text-white flex items-center justify-center font-black text-lg shadow-xs active:scale-95 cursor-pointer"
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
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer active:scale-95 ${
                                deliverQty === preset
                                  ? "bg-sky-500 text-white border-sky-400 shadow-xs"
                                  : "bg-card text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Jars Collected / Returned */}
                    {canCollectJars && (
                      <div className="p-3 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border-2 border-emerald-200 dark:border-emerald-800/60 space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                            <span className="text-base">🔄</span>
                            <span>Jars Collected</span>
                          </label>
                          <span className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">জার ফেরত</span>
                        </div>

                        <div className="flex items-center justify-between bg-card dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 rounded-xl p-1 shadow-xs">
                          <button
                            type="button"
                            onClick={() => setEmptyCollected(Math.max(0, emptyCollected - 1))}
                            className="h-9 w-9 rounded-lg bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer"
                          >
                            -
                          </button>
                          <div className="text-center">
                            <span className="text-lg font-black text-foreground">{emptyCollected}</span>
                            <span className="text-[10px] text-muted-foreground block -mt-1">
                              {customerHolding > 0 ? `House has ${customerHolding}` : "Jars (জার)"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEmptyCollected(emptyCollected + 1)}
                            className="h-9 w-9 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center font-black text-lg shadow-xs active:scale-95 cursor-pointer"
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
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer active:scale-95 ${
                                emptyCollected === preset
                                  ? "bg-emerald-500 text-white border-emerald-400 shadow-xs"
                                  : "bg-card text-foreground border-border hover:bg-muted"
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

                {paymentMethod !== "CREDIT" && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-2 text-xs font-bold text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          min={0}
                          value={amountCollected}
                          onChange={(e) => setAmountCollected(parseFloat(e.target.value) || 0)}
                          placeholder={`Amount (₹${orderToDeliver.total_amount})`}
                          className="text-sm font-black pl-7"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setAmountCollected(orderToDeliver.total_amount)}
                        className="px-3 py-2 rounded-xl text-xs font-bold bg-muted hover:bg-muted/80 text-foreground border border-border cursor-pointer active:scale-95"
                      >
                        Exact ₹{orderToDeliver.total_amount}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Delivery Notes */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Notes (ঐচ্ছিক মন্তব্য)
                </label>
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

      {/* QUICK REASSIGN STAFF DIALOG */}
      <Dialog
        isOpen={Boolean(orderToReassign)}
        onClose={() => !isReassigning && setOrderToReassign(null)}
        className="max-w-sm"
      >
        {orderToReassign && (
          <div className="p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-foreground">
                Assign Delivery Staff
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Order #{orderToReassign.order_number} • {orderToReassign.customer_name}
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleExecuteReassign(null)}
                disabled={isReassigning}
                className="w-full p-2.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold text-left flex items-center justify-between transition-all cursor-pointer"
              >
                <span>-- Unassigned / ফ্লিট পুল --</span>
                {!orderToReassign.assigned_staff_id && <CheckCircle2 className="h-4 w-4 text-primary" />}
              </button>

              {staffList.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleExecuteReassign(s.id)}
                  disabled={isReassigning}
                  className="w-full p-2.5 rounded-xl border border-border bg-card hover:bg-muted text-xs font-bold text-left flex items-center justify-between transition-all cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-sky-600" />
                    {s.full_name}
                  </span>
                  {orderToReassign.assigned_staff_id === s.id && <CheckCircle2 className="h-4 w-4 text-primary" />}
                </button>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setOrderToReassign(null)}
                disabled={isReassigning}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <EditOrderModal
        order={orderToEdit}
        products={products}
        staffList={staffList}
        isOpen={Boolean(orderToEdit)}
        onClose={() => setOrderToEdit(null)}
        onSaved={async () => {
          const freshRes = await getOrders();
          if (freshRes.success && freshRes.data) {
            setOrders(freshRes.data);
            if (cachedOrdersState) cachedOrdersState.orders = freshRes.data;
          }
        }}
      />
    </div>
  );
}
