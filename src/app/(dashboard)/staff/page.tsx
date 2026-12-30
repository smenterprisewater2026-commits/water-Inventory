"use client";

import * as React from "react";
import {
  ShieldCheck,
  Truck,
  Phone,
  CheckCircle2,
  XCircle,
  Key,
  CreditCard,
  Edit,
  Plus,
  UserPlus,
  Mail,
  Calendar,
  DollarSign,
  MapPin,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  UserCheck,
  AlertCircle,
  Boxes,
  Trash2,
} from "lucide-react";
import { Card, CardHeader, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Dialog } from "@/components/ui/Dialog";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { StaffRecord, CreateStaffAccountInput } from "@/modules/staff/staff.schema";
import {
  getStaffMembers,
  createStaffAccount,
  updateStaffPermissions,
  updateStaffSalary,
  toggleStaffStatus,
  updateStaffPin,
  deleteStaffAccount,
} from "@/modules/staff/staff.service";
import { getOrders, executeDeliveryStop, assignOrderStaff } from "@/modules/orders/order.service";
import { returnStaffJarsToStock } from "@/modules/jars/jar.service";
import { ExistingNameHint } from "@/components/forms/ExistingNameHint";
import PayrollPage from "@/app/(dashboard)/payroll/page";
import { OrderRecord } from "@/modules/orders/order.schema";
import { formatCurrency } from "@/lib/utils";
import { formatISTTime, getISTDateString } from "@/lib/ist";

const STAFF_STORAGE_KEY = "aquatrack_staff_cache_v2";
const STAFF_CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL for zero-latency instant transitions

// Module-level client cache for instant staff view
let cachedStaffState: {
  staffList: StaffRecord[];
  dailyOrders: OrderRecord[];
  date: string;
  timestamp: number;
} | null = null;

function getInitialStaffData() {
  if (cachedStaffState && cachedStaffState.staffList.length > 0) {
    return cachedStaffState;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(STAFF_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed?.staffList) && parsed.staffList.length > 0) {
          cachedStaffState = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }
  return { staffList: [], dailyOrders: [], date: "" };
}

export default function StaffManagementPage() {
  const { addToast } = useToast();
  const initialData = React.useMemo(() => getInitialStaffData(), []);

  const [activeTab, setActiveTab] = React.useState<"deliveries" | "directory" | "payroll">("deliveries");
  const [staffList, setStaffList] = React.useState<StaffRecord[]>(() => initialData.staffList || []);
  const [isLoadingStaff, setIsLoadingStaff] = React.useState<boolean>(() => initialData.staffList.length === 0);
  const [selectedStaff, setSelectedStaff] = React.useState<StaffRecord | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = React.useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false);

  // Daily Deliveries Tracking State
  const [selectedDate, setSelectedDate] = React.useState<string>(() => getISTDateString());
  const [dailyOrders, setDailyOrders] = React.useState<OrderRecord[]>(() => initialData.dailyOrders || []);
  const [isLoadingOrders, setIsLoadingOrders] = React.useState<boolean>(() => initialData.dailyOrders.length === 0);
  const [expandedStaffIds, setExpandedStaffIds] = React.useState<Record<string, boolean>>({});
  const [staffViewFilter, setStaffViewFilter] = React.useState<string>("ALL");

  // Direct Delivery Execution Modal State
  const [orderToDeliver, setOrderToDeliver] = React.useState<OrderRecord | null>(null);
  const [deliverStaffId, setDeliverStaffId] = React.useState<string>("");
  const [deliverQty, setDeliverQty] = React.useState<number>(1);
  const [emptyCollected, setEmptyCollected] = React.useState<number>(0);
  const [amountCollected, setAmountCollected] = React.useState<number>(0);
  const [paymentMethod, setPaymentMethod] = React.useState<"CASH" | "UPI" | "CREDIT">("CASH");
  const [deliveryNotes, setDeliveryNotes] = React.useState<string>("");
  const [isDelivering, setIsDelivering] = React.useState(false);

  // Return Jars to Godown Stock Modal State
  const [isReturnModalOpen, setIsReturnModalOpen] = React.useState(false);
  const [returnStaffId, setReturnStaffId] = React.useState("");
  const [returnStaffName, setReturnStaffName] = React.useState("");
  const [returnQty, setReturnQty] = React.useState(1);
  const [returnNotes, setReturnNotes] = React.useState("");
  const [isSubmittingReturn, setIsSubmittingReturn] = React.useState(false);

  const openReturnModal = (staffId: string, staffName: string, defaultQty?: number) => {
    setReturnStaffId(staffId);
    setReturnStaffName(staffName);
    setReturnQty(defaultQty && defaultQty > 0 ? defaultQty : 1);
    setReturnNotes("");
    setIsReturnModalOpen(true);
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnStaffId || returnQty <= 0) {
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
        staff_id: returnStaffId,
        quantity: returnQty,
        notes: returnNotes || `Delivery staff ${returnStaffName} returned jars to godown`,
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
      await loadOrdersForDate(selectedDate, true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to return jars to stock.";
      addToast({ type: "error", title: "Stock Return Failed", message: msg });
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  // Edit Permissions & Salary form state
  const [canPos, setCanPos] = React.useState(false);
  const [canWarehouse, setCanWarehouse] = React.useState(false);
  const [canManageCustomers, setCanManageCustomers] = React.useState(false);
  const [canManageOrders, setCanManageOrders] = React.useState(false);
  const [salaryAmount, setSalaryAmount] = React.useState(18000);
  const [salaryType, setSalaryType] = React.useState<"MONTHLY" | "FIXED_PERIOD">("MONTHLY");

  // Create Staff Form state
  const [newFullName, setNewFullName] = React.useState("");
  const [newEmail, setNewEmail] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [newPin, setNewPin] = React.useState("123456");
  const [newPhone, setNewPhone] = React.useState("");
  const [newSalary, setNewSalary] = React.useState("18000");
  const [newSalaryType] = React.useState<"MONTHLY" | "FIXED_PERIOD">("MONTHLY");
  const [newCanPos, setNewCanPos] = React.useState(false);
  const [newCanWarehouse, setNewCanWarehouse] = React.useState(false);
  const [newCanCustomers, setNewCanCustomers] = React.useState(false);
  const [newCanOrders, setNewCanOrders] = React.useState(true);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  useSubmitLoadingSync(isSubmitting, "Saving Staff Account...", "স্টাফ তথ্য সংরক্ষণ হচ্ছে...");
  useSubmitLoadingSync(isDelivering, "Completing Delivery...", "ডেলিভারি সম্পন্ন হচ্ছে...");
  useSubmitLoadingSync(isSubmittingReturn, "Updating Jars...", "জার হিসাব আপডেট হচ্ছে...");
  const [createErrors, setCreateErrors] = React.useState<{
    fullName?: string;
    phone?: string;
    pin?: string;
    email?: string;
  }>({});

  // Edit PIN Modal State
  const [editingPinStaff, setEditingPinStaff] = React.useState<StaffRecord | null>(null);
  const [editPinValue, setEditPinValue] = React.useState("");
  const [pinError, setPinError] = React.useState("");
  const [isUpdatingPin, setIsUpdatingPin] = React.useState(false);

  // Delete Staff State
  const [staffToDelete, setStaffToDelete] = React.useState<StaffRecord | null>(null);
  const [isDeletingStaff, setIsDeletingStaff] = React.useState(false);

  // Load Staff List
  const loadStaff = React.useCallback(async (forceRefresh = false) => {
    const now = Date.now();
    const hasFreshStaff =
      !forceRefresh &&
      cachedStaffState &&
      cachedStaffState.staffList.length > 0 &&
      now - (cachedStaffState.timestamp || 0) < STAFF_CACHE_TTL_MS;

    if (hasFreshStaff) {
      return;
    }

    if (!cachedStaffState || cachedStaffState.staffList.length === 0) {
      setIsLoadingStaff(true);
    }
    const res = await getStaffMembers();
    setIsLoadingStaff(false);
    if (res.success && res.data) {
      setStaffList(res.data);
      cachedStaffState = {
        staffList: res.data,
        dailyOrders: cachedStaffState?.dailyOrders || [],
        date: cachedStaffState?.date || "",
        timestamp: Date.now(),
      };
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(cachedStaffState));
        } catch {}
      }
    } else {
      setStaffList([]);
    }
  }, []);

  // Load Daily Orders for Selected Date
  const loadOrdersForDate = React.useCallback(async (targetDate: string, forceRefresh = false) => {
    const now = Date.now();
    const hasFreshOrders =
      !forceRefresh &&
      cachedStaffState &&
      cachedStaffState.dailyOrders.length > 0 &&
      cachedStaffState.date === targetDate &&
      now - (cachedStaffState.timestamp || 0) < STAFF_CACHE_TTL_MS;

    if (hasFreshOrders) {
      return;
    }

    if (!cachedStaffState || cachedStaffState.dailyOrders.length === 0 || cachedStaffState.date !== targetDate) {
      setIsLoadingOrders(true);
    }
    try {
      const res = await getOrders({ date: targetDate });
      if (res.success && res.data) {
        // Match either delivery_date or created_at date
        const matched = res.data.filter(
          (o) => o.delivery_date === targetDate || (o.created_at && o.created_at.startsWith(targetDate))
        );
        setDailyOrders(matched);
        cachedStaffState = {
          staffList: cachedStaffState?.staffList || [],
          dailyOrders: matched,
          date: targetDate,
          timestamp: Date.now(),
        };
        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(cachedStaffState));
          } catch {}
        }
      } else {
        setDailyOrders([]);
      }
    } catch {
      setDailyOrders([]);
    } finally {
      setIsLoadingOrders(false);
    }
  }, []);

  React.useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  React.useEffect(() => {
    loadOrdersForDate(selectedDate);
  }, [selectedDate, loadOrdersForDate]);

  // Toggle expand/collapse for staff delivery history card
  const toggleStaffExpand = (staffId: string) => {
    setExpandedStaffIds((prev) => ({
      ...prev,
      [staffId]: !prev[staffId],
    }));
  };

  // Open Direct Delivery Modal
  const openDeliverModal = (order: OrderRecord, fallbackStaffId?: string) => {
    setOrderToDeliver(order);
    const assignedId = order.assigned_staff_id || fallbackStaffId || (staffList.length > 0 ? staffList[0].id : "");
    setDeliverStaffId(assignedId);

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
  };

  // Confirm Direct Delivery Execution
  const handleConfirmDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderToDeliver) return;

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
        message: "Collected jars count cannot be negative.",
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

      addToast({
        type: "success",
        title: "Delivery Completed! / ডেলিভারি সম্পন্ন",
        message: `Order #${orderToDeliver.order_number} marked delivered. Customer jars & dues updated.`,
      });

      setOrderToDeliver(null);
      await loadOrdersForDate(selectedDate, true);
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

  // Staff Management Modal Openers
  const openEditModal = (staff: StaffRecord) => {
    setSelectedStaff(staff);
    setCanPos(staff.can_pos);
    setCanWarehouse(staff.can_warehouse);
    setCanManageCustomers(staff.can_manage_customers);
    setCanManageOrders(staff.can_manage_orders);
    setSalaryAmount(staff.salary_amount);
    setSalaryType(staff.salary_type);
    setIsEditModalOpen(true);
  };

  const handleSavePermissions = async () => {
    if (!selectedStaff) return;

    const permRes = await updateStaffPermissions(selectedStaff.id, {
      can_pos: canPos,
      can_warehouse: canWarehouse,
      can_manage_customers: canManageCustomers,
      can_manage_orders: canManageOrders,
    });

    const salRes = await updateStaffSalary(selectedStaff.id, salaryAmount, salaryType);

    if (permRes.success && salRes.success) {
      setStaffList((prev) =>
        prev.map((s) =>
          s.id === selectedStaff.id
            ? {
                ...s,
                can_pos: canPos,
                can_warehouse: canWarehouse,
                can_manage_customers: canManageCustomers,
                can_manage_orders: canManageOrders,
                salary_amount: salaryAmount,
                salary_type: salaryType,
              }
            : s
        )
      );

      addToast({
        type: "success",
        title: "Permissions Updated",
        message: `Updated modular access rights for ${selectedStaff.full_name}.`,
      });
      setIsEditModalOpen(false);
    } else {
      addToast({
        type: "error",
        title: "Update Failed",
        message: permRes.error || salRes.error || "Failed to update permissions.",
      });
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();

    const errs: { fullName?: string; phone?: string; pin?: string; email?: string } = {};
    if (!newFullName.trim() || newFullName.trim().length < 2) {
      errs.fullName = "Full name must be at least 2 characters.";
    }
    if (newPhone.trim().length < 6) {
      errs.phone = "Phone number must be at least 6 digits (ফোন নম্বর কমপক্ষে ৬ ডিজিট হতে হবে).";
    }
    if (!/^\d{6}$/.test(newPin.trim())) {
      errs.pin = "Staff login PIN must be exactly 6 numeric digits.";
    }
    if (newEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail.trim())) {
      errs.email = "Please enter a valid email address.";
    }

    if (Object.keys(errs).length > 0) {
      setCreateErrors(errs);
      addToast({
        type: "error",
        title: "Missing Required Fields",
        message: Object.values(errs)[0],
      });
      return;
    }
    setCreateErrors({});

    setIsSubmitting(true);

    try {
      const input: CreateStaffAccountInput = {
        full_name: newFullName.trim(),
        email: newEmail.trim() || undefined,
        password: newPassword.trim() || undefined,
        login_pin: newPin.trim(),
        phone: newPhone.trim(),
        salary_amount: Number(newSalary) || 0,
        salary_type: newSalaryType,
        can_pos: newCanPos,
        can_warehouse: newCanWarehouse,
        can_manage_customers: newCanCustomers,
        can_manage_orders: newCanOrders,
      };

      const res = await createStaffAccount(input);

      if (res.success && res.data) {
        const created = res.data;
        setStaffList((prev) => [created, ...prev]);

        addToast({
          type: "success",
          title: "Staff Account Provisioned",
          message: `Account created for ${newFullName} with 6-digit PIN ${newPin}.`,
        });
        setIsCreateModalOpen(false);
        // Reset form
        setNewFullName("");
        setNewEmail("");
        setNewPassword("");
        setNewPin("123456");
        setNewPhone("");
        setNewSalary("18000");
        setNewCanPos(false);
        setNewCanWarehouse(false);
        setNewCanCustomers(false);
        setNewCanOrders(true);
      } else {
        addToast({
          type: "error",
          title: "Failed to Create Staff",
          message: res.error || "An error occurred while provisioning account.",
        });
      }
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Failed to Create Staff",
        message: err instanceof Error ? err.message : "Network timeout while creating staff account.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPinStaff) return;
    if (!/^\d{6}$/.test(editPinValue.trim())) {
      setPinError("PIN must be exactly 6 numeric digits.");
      addToast({
        type: "error",
        title: "Invalid PIN",
        message: "PIN must be exactly 6 numeric digits.",
      });
      return;
    }
    setPinError("");
    setIsUpdatingPin(true);
    try {
      const res = await updateStaffPin(editingPinStaff.id, editPinValue.trim());
      if (res.success) {
        setStaffList((prev) =>
          prev.map((s) => (s.id === editingPinStaff.id ? { ...s, login_pin: editPinValue.trim() } : s))
        );
        addToast({
          type: "success",
          title: "PIN Updated",
          message: `6-digit login PIN for ${editingPinStaff.full_name} updated successfully.`,
        });
        setEditingPinStaff(null);
      } else {
        addToast({
          type: "error",
          title: "Failed to Update PIN",
          message: res.error || "Could not update PIN.",
        });
      }
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Failed to Update PIN",
        message: err instanceof Error ? err.message : "Network timeout while updating PIN.",
      });
    } finally {
      setIsUpdatingPin(false);
    }
  };

  const handleToggleActive = async (staff: StaffRecord) => {
    const nextState = !staff.is_active;
    const res = await toggleStaffStatus(staff.id, nextState);
    if (res.success) {
      setStaffList((prev) =>
        prev.map((s) => (s.id === staff.id ? { ...s, is_active: nextState } : s))
      );
      addToast({
        type: "info",
        title: nextState ? "Staff Activated" : "Staff Deactivated",
        message: `${staff.full_name} is now ${nextState ? "active" : "deactivated"}.`,
      });
    } else {
      addToast({
        type: "error",
        title: "Action Failed",
        message: res.error || "Could not toggle status.",
      });
    }
  };

  const handleDeleteStaff = async () => {
    if (!staffToDelete) return;

    const target = staffToDelete;
    setIsDeletingStaff(true);
    const res = await deleteStaffAccount(target.id);
    setIsDeletingStaff(false);

    if (res.success) {
      setStaffList((prev) => prev.filter((s) => s.id !== target.id));
      setStaffToDelete(null);
      addToast({
        type: "success",
        title: "Staff Account Deleted",
        message: `${target.full_name} can no longer sign in. Delivery and payment history is preserved.`,
      });
    } else {
      addToast({
        type: "error",
        title: "Delete Failed",
        message:
          res.error ||
          "This staff member has delivery/payment history and cannot be deleted. Deactivate them instead.",
      });
    }
  };

  // Daily Deliveries Aggregation
  const activeStaffMembers = React.useMemo(() => {
    return staffList.filter((s) => s.is_active !== false);
  }, [staffList]);

  const dailyTotalOrders = dailyOrders.length;
  const dailyDeliveredOrders = dailyOrders.filter((o) => o.status === "DELIVERED");
  const dailyTotalJarsDelivered = dailyDeliveredOrders.reduce((sum, o) => {
    return sum + (o.actual_quantity_delivered || o.items.reduce((s, i) => s + i.quantity, 0));
  }, 0);
  const dailyTotalEmptyCollected = dailyDeliveredOrders.reduce((sum, o) => {
    return sum + (o.empty_jars_collected || 0);
  }, 0);
  const dailyTotalCashCollected = dailyDeliveredOrders.reduce((sum, o) => {
    return sum + Number(o.amount_paid || 0);
  }, 0);

  // Group daily orders by staff
  const staffOrdersMap = React.useMemo(() => {
    const map = new Map<string, OrderRecord[]>();
    // Initialize active staff with empty list
    activeStaffMembers.forEach((s) => map.set(s.id, []));
    map.set("unassigned", []);

    dailyOrders.forEach((o) => {
      const key = o.assigned_staff_id && map.has(o.assigned_staff_id) ? o.assigned_staff_id : "unassigned";
      const existing = map.get(key) || [];
      existing.push(o);
      map.set(key, existing);
    });

    return map;
  }, [activeStaffMembers, dailyOrders]);

  const unassignedOrders = staffOrdersMap.get("unassigned") || [];

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Uniform Orders-Matched Sky→Blue→Indigo Header */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white">
              Staff & Deliveries (স্টাফ)
            </h1>
            <Badge className="bg-white/20 text-white border border-white/25 text-[10px] font-bold">
              Team & Fleet
            </Badge>
          </div>
          <p className="text-[11px] sm:text-xs text-sky-100 mt-0.5">
            Manage drivers, PINs, access rights, and daily deliveries.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsCreateModalOpen(true)}
            className="gap-1.5 h-9 bg-white text-blue-700 hover:bg-sky-50 font-black shadow-sm active:scale-95 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>+ Add Staff</span>
          </Button>
        </div>
      </div>

      {/* Main 3-Tab Switcher: Deliveries | Staff Accounts | Work & Payroll */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-muted/50 border border-border overflow-x-auto max-w-full select-none scrollbar-none">
        <button
          type="button"
          data-tour="staff-tab-deliveries"
          onClick={() => setActiveTab("deliveries")}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
            activeTab === "deliveries"
              ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/25"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Truck className="h-4 w-4" />
          <span>Deliveries & Stops (ডেলিভারি)</span>
          {dailyOrders.length > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20 text-white font-mono">
              {dailyOrders.length}
            </span>
          )}
        </button>

        <button
          type="button"
          data-tour="staff-tab-directory"
          onClick={() => setActiveTab("directory")}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
            activeTab === "directory"
              ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md shadow-sky-500/25"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <UserCheck className="h-4 w-4" />
          <span>Staff Accounts (স্টাফ তালিকা)</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-muted text-muted-foreground font-mono">
            {staffList.length}
          </span>
        </button>

        <button
          type="button"
          data-tour="staff-tab-payroll"
          onClick={() => setActiveTab("payroll")}
          className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
            activeTab === "payroll"
              ? "bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-md shadow-purple-500/25"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <DollarSign className="h-4 w-4" />
          <span>Work & Payroll (কাজ ও বেতন)</span>
        </button>
      </div>

      {/* =========================================================================
          TAB 1: DAILY DELIVERIES & STOPS TRACKER
          ========================================================================= */}
      {activeTab === "deliveries" && (
        <div className="space-y-3">
          {/* 1. Compact 1-Row Date & Refresh Bar */}
          <div className="flex items-center gap-1.5 p-2 rounded-2xl bg-card border border-border shadow-xs overflow-x-auto no-scrollbar">
            <Calendar className="h-4 w-4 text-sky-600 shrink-0 ml-1" />
            <button
              type="button"
              onClick={() => setSelectedDate(getISTDateString())}
              className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer active:scale-95 ${
                selectedDate === getISTDateString()
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-muted text-foreground"
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedDate(getISTDateString(new Date(Date.now() - 86400000)));
              }}
              className={`shrink-0 px-2.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer active:scale-95 ${
                selectedDate === getISTDateString(new Date(Date.now() - 86400000))
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                  : "bg-muted text-foreground"
              }`}
            >
              Yesterday
            </button>
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-8 text-xs w-32 sm:w-36 font-bold shrink-0 px-2"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => loadOrdersForDate(selectedDate, true)}
              disabled={isLoadingOrders}
              className="h-8 w-8 p-0 shrink-0 ml-auto rounded-xl cursor-pointer"
              aria-label="Refresh deliveries"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingOrders ? "animate-spin" : ""}`} />
            </Button>
          </div>

          {/* 2. Compact Single-Row 4-Column Mini-KPI Strip */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
            <div className="rounded-2xl border-2 border-sky-300 dark:border-sky-700/60 bg-sky-50/90 dark:bg-sky-950/35 px-1.5 py-2 text-center shadow-xs">
              <span className="text-[9px] font-black uppercase text-sky-700 dark:text-sky-300 block">
                Done
              </span>
              <span className="text-sm sm:text-xl font-black text-sky-800 dark:text-sky-200 tabular-nums leading-tight block mt-0.5">
                {dailyDeliveredOrders.length}/{dailyTotalOrders}
              </span>
            </div>

            <div className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/90 dark:bg-emerald-950/35 px-1.5 py-2 text-center shadow-xs">
              <span className="text-[9px] font-black uppercase text-emerald-700 dark:text-emerald-300 block">
                Given
              </span>
              <span className="text-sm sm:text-xl font-black text-emerald-800 dark:text-emerald-200 tabular-nums leading-tight block mt-0.5">
                {dailyTotalJarsDelivered}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (staffList.length > 0) {
                  openReturnModal(staffList[0]?.id || "", staffList[0]?.full_name || "Staff", dailyTotalEmptyCollected);
                }
              }}
              className="rounded-2xl border-2 border-amber-300 dark:border-amber-700/60 bg-amber-50/90 dark:bg-amber-950/35 px-1.5 py-2 text-center shadow-xs cursor-pointer active:scale-95"
              title="Tap to return empty jars to stock"
            >
              <span className="text-[9px] font-black uppercase text-amber-800 dark:text-amber-300 block">
                Empty
              </span>
              <span className="text-sm sm:text-xl font-black text-amber-800 dark:text-amber-200 tabular-nums leading-tight block mt-0.5">
                {dailyTotalEmptyCollected}
              </span>
            </button>

            <div className="rounded-2xl border-2 border-purple-300 dark:border-purple-700/60 bg-purple-50/90 dark:bg-purple-950/35 px-1.5 py-2 text-center shadow-xs">
              <span className="text-[9px] font-black uppercase text-purple-800 dark:text-purple-300 block">
                Cash
              </span>
              <span className="text-xs sm:text-xl font-black text-purple-800 dark:text-purple-200 tabular-nums leading-tight block mt-0.5 truncate">
                {formatCurrency(dailyTotalCashCollected)}
              </span>
            </div>
          </div>

          {/* 3. Horizontal Staff Quick-Jump Pill Bar (Zero Hunting!) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setStaffViewFilter("ALL")}
              className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
                staffViewFilter === "ALL"
                  ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm"
                  : "bg-card text-foreground border border-border"
              }`}
            >
              All ({dailyTotalOrders})
            </button>

            {unassignedOrders.length > 0 && (
              <button
                type="button"
                onClick={() => setStaffViewFilter(staffViewFilter === "UNASSIGNED" ? "ALL" : "UNASSIGNED")}
                className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                  staffViewFilter === "UNASSIGNED"
                    ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm"
                    : "bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-700"
                }`}
              >
                <AlertCircle className="h-3 w-3" />
                Unassigned ({unassignedOrders.length})
              </button>
            )}

            {activeStaffMembers.map((st) => {
              const sOrders = staffOrdersMap.get(st.id) || [];
              const sDone = sOrders.filter((o) => o.status === "DELIVERED").length;
              const isSelected = staffViewFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStaffViewFilter(isSelected ? "ALL" : st.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-black transition-all cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? "bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-sm"
                      : sOrders.length > 0
                      ? "bg-white dark:bg-slate-800 text-foreground border-2 border-sky-300 dark:border-sky-700"
                      : "bg-muted/70 text-muted-foreground border border-border"
                  }`}
                >
                  {st.full_name.split(" ")[0]}{" "}
                  <span className={isSelected ? "text-sky-100" : "text-sky-700 dark:text-sky-300"}>
                    {sDone}/{sOrders.length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 4. Unassigned Orders Pool (Shown compactly when ALL or UNASSIGNED) */}
          {unassignedOrders.length > 0 && (staffViewFilter === "UNASSIGNED" || staffViewFilter === "ALL") && (
            <div className="p-3 rounded-2xl border-2 border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/25 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="text-xs font-black text-amber-950 dark:text-amber-200">
                    {unassignedOrders.length} Unassigned Orders (স্টাফ দেওয়া বাকি)
                  </span>
                </div>
                {staffViewFilter === "ALL" && unassignedOrders.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setStaffViewFilter("UNASSIGNED")}
                    className="text-[10px] font-black text-amber-800 dark:text-amber-300 underline cursor-pointer shrink-0"
                  >
                    View all
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                {(staffViewFilter === "UNASSIGNED" ? unassignedOrders : unassignedOrders.slice(0, 2)).map((o) => (
                  <div key={o.id} className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/60 text-xs flex items-center justify-between gap-2 shadow-xs">
                    <div className="min-w-0">
                      <p className="font-black text-foreground truncate">{o.customer_name}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {o.items.reduce((s, i) => s + i.quantity, 0)} items • <strong className="text-sky-700 dark:text-sky-300">{formatCurrency(o.total_amount)}</strong>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => openDeliverModal(o)}
                      className="h-8 px-2.5 text-[10px] font-black bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shrink-0 cursor-pointer"
                    >
                      Assign ›
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Distinct Color-Coded Staff Execution Cards (Orders Visible Directly!) */}
          {isLoadingOrders ? (
            <div className="py-12 text-center text-xs text-muted-foreground flex flex-col items-center gap-2">
              <RefreshCw className="h-5 w-5 animate-spin text-primary" />
              <span>Loading daily staff deliveries...</span>
            </div>
          ) : activeStaffMembers.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-border text-xs text-muted-foreground space-y-2">
              <p className="font-bold text-foreground text-sm">No Active Staff Members</p>
              <p>Add staff accounts to assign orders and track doorstep deliveries.</p>
            </div>
          ) : staffViewFilter !== "UNASSIGNED" ? (
            <div className="space-y-3">
              {activeStaffMembers
                .filter((st) => staffViewFilter === "ALL" || st.id === staffViewFilter)
                .map((staff, idx) => {
                  const staffOrders = staffOrdersMap.get(staff.id) || [];
                  const deliveredCount = staffOrders.filter((o) => o.status === "DELIVERED").length;
                  const pct = staffOrders.length > 0 ? Math.round((deliveredCount / staffOrders.length) * 100) : 0;
                  const totalJars = staffOrders.filter((o) => o.status === "DELIVERED").reduce((sum, o) => {
                    return sum + (o.actual_quantity_delivered || o.items.reduce((s, i) => s + i.quantity, 0));
                  }, 0);
                  const totalEmpties = staffOrders.filter((o) => o.status === "DELIVERED").reduce((sum, o) => {
                    return sum + (o.empty_jars_collected || 0);
                  }, 0);
                  const totalCollected = staffOrders.filter((o) => o.status === "DELIVERED").reduce((sum, o) => {
                    return sum + Number(o.amount_paid || 0);
                  }, 0);

                  // Distinct vibrant palette per staff card so each person stands out instantly
                  const staffPalettes = [
                    { grad: "from-sky-500 via-blue-600 to-indigo-600", border: "border-sky-400 dark:border-sky-600", tint: "bg-sky-50/70 dark:bg-sky-950/20" },
                    { grad: "from-emerald-500 via-teal-600 to-cyan-600", border: "border-emerald-400 dark:border-emerald-600", tint: "bg-emerald-50/70 dark:bg-emerald-950/20" },
                    { grad: "from-indigo-500 via-purple-600 to-fuchsia-600", border: "border-indigo-400 dark:border-indigo-600", tint: "bg-indigo-50/70 dark:bg-indigo-950/20" },
                    { grad: "from-amber-500 via-orange-500 to-rose-500", border: "border-amber-400 dark:border-amber-600", tint: "bg-amber-50/70 dark:bg-amber-950/20" },
                    { grad: "from-rose-500 via-pink-600 to-purple-600", border: "border-rose-400 dark:border-rose-600", tint: "bg-rose-50/70 dark:bg-rose-950/20" },
                  ];
                  const palette = staffPalettes[idx % staffPalettes.length];

                  // Orders are OPEN by default whenever the staff has orders or is selected!
                  const isExpanded =
                    expandedStaffIds[staff.id] !== undefined
                      ? expandedStaffIds[staff.id]
                      : staffViewFilter === staff.id || staffOrders.length > 0;

                  return (
                    <Card
                      key={staff.id}
                      className={`border-2 ${palette.border} shadow-md overflow-hidden transition-all`}
                    >
                      {/* Distinct Colored Staff Header with Progress Bar */}
                      <div
                        onClick={() => toggleStaffExpand(staff.id)}
                        className={`p-3 bg-gradient-to-r ${palette.grad} text-white space-y-2 cursor-pointer select-none`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/25 text-white font-black text-sm shadow-xs">
                              {staff.full_name.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="font-black text-sm sm:text-base text-white truncate">
                                  {staff.full_name}
                                </h3>
                                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-white/25 text-white">
                                  {deliveredCount}/{staffOrders.length} ({pct}%)
                                </span>
                              </div>
                              <a
                                href={`tel:${staff.phone}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-[11px] text-white/90 hover:text-white inline-flex items-center gap-1 font-mono"
                              >
                                <Phone className="h-3 w-3" />
                                {staff.phone}
                              </a>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openReturnModal(staff.id, staff.full_name, totalEmpties);
                              }}
                              className="h-8 px-2.5 rounded-lg bg-white text-slate-900 font-black text-[11px] flex items-center gap-1 cursor-pointer active:scale-95 shadow-xs"
                              title="Return collected jars to godown stock"
                            >
                              <Boxes className="h-3.5 w-3.5" />
                              <span>Return</span>
                            </button>

                            <div className="h-8 w-8 flex items-center justify-center rounded-lg bg-white/20 text-white">
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </div>
                          </div>
                        </div>

                        {/* Route Completion Progress Bar */}
                        <div className="h-1.5 w-full rounded-full bg-white/25 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-white transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {/* Compact 4-Column Mini Stats Strip */}
                        <div className="grid grid-cols-4 gap-1.5 text-center">
                          <div className="rounded-lg bg-white/15 py-1 px-1">
                            <span className="text-[9px] font-bold uppercase text-white/85 block">Done</span>
                            <span className="text-xs font-black text-white">{deliveredCount}/{staffOrders.length}</span>
                          </div>
                          <div className="rounded-lg bg-white/15 py-1 px-1">
                            <span className="text-[9px] font-bold uppercase text-white/85 block">Given</span>
                            <span className="text-xs font-black text-white">{totalJars} 💧</span>
                          </div>
                          <div className="rounded-lg bg-white/15 py-1 px-1">
                            <span className="text-[9px] font-bold uppercase text-white/85 block">Empty</span>
                            <span className="text-xs font-black text-white">{totalEmpties} 🔄</span>
                          </div>
                          <div className="rounded-lg bg-white/15 py-1 px-1">
                            <span className="text-[9px] font-bold uppercase text-white/85 block">Cash</span>
                            <span className="text-xs font-black text-white truncate block">{formatCurrency(totalCollected)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Orders Shown Directly Below Header (No Hidden Arrow Hunt!) */}
                      {isExpanded && (
                        <div className={`p-3 sm:p-3.5 ${palette.tint} space-y-2`}>
                          <div className="flex items-center justify-between text-xs font-extrabold text-foreground">
                            <span className="flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-sky-600" />
                              {staff.full_name} — {staffOrders.length} Stop(s)
                            </span>
                            <span className="text-[11px] font-bold text-muted-foreground">
                              {deliveredCount} সম্পন্ন • {staffOrders.length - deliveredCount} বাকি
                            </span>
                        </div>

                        {staffOrders.length === 0 ? (
                          <div className="p-5 text-center rounded-xl bg-card border border-dashed border-border text-xs text-muted-foreground">
                            {selectedDate}-এ {staff.full_name}-কে কোন অর্ডার দেওয়া হয়নি।
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            {staffOrders.map((order, stopIdx) => {
                              const isDelivered = order.status === "DELIVERED";
                              const orderJars = order.items.reduce((sum, i) => sum + i.quantity, 0);

                              return (
                                <div
                                  key={order.id}
                                  className={`p-3 rounded-2xl border-2 border-l-4 transition-all space-y-2 shadow-sm ${
                                    isDelivered
                                      ? "border-emerald-300 dark:border-emerald-700 border-l-emerald-600 bg-gradient-to-br from-emerald-100/95 via-teal-50/90 to-emerald-50 dark:from-emerald-950/60 dark:via-teal-950/40 dark:to-slate-900"
                                      : "border-amber-300 dark:border-amber-700 border-l-amber-500 bg-gradient-to-br from-amber-100/95 via-yellow-50/90 to-orange-50 dark:from-amber-950/60 dark:via-orange-950/40 dark:to-slate-900"
                                  }`}
                                >
                                  {/* Stop Header */}
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white font-black text-[10px] ${
                                          isDelivered ? "bg-emerald-600" : "bg-amber-500"
                                        }`}
                                      >
                                        {stopIdx + 1}
                                      </span>
                                      <h4 className="font-black text-sm text-foreground truncate">
                                        {order.customer_name}
                                      </h4>
                                    </div>

                                    <span
                                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-black text-white ${
                                        isDelivered ? "bg-emerald-600" : "bg-amber-500"
                                      }`}
                                    >
                                      {isDelivered ? "✓ Done (সম্পন্ন)" : "⏳ Pending (বাকি)"}
                                    </span>
                                  </div>

                                  {/* Compact Contact + Address */}
                                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                    <span className="inline-flex items-center gap-1 truncate min-w-0">
                                      <MapPin className="h-3 w-3 text-rose-500 shrink-0" />
                                      <span className="truncate">{order.delivery_address}</span>
                                    </span>
                                    {order.customer_phone && (
                                      <a
                                        href={`tel:${order.customer_phone}`}
                                        className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/85 dark:bg-slate-900 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-700 font-black text-[10px]"
                                      >
                                        <Phone className="h-2.5 w-2.5" />
                                        Call
                                      </a>
                                    )}
                                  </div>

                                  {/* Compact 3-Grid Tally */}
                                  <div className="grid grid-cols-3 gap-1.5 text-center">
                                    <div className="py-1 px-1.5 rounded-lg bg-white/75 dark:bg-slate-900/60 border border-black/5 dark:border-white/10">
                                      <span className="text-[9px] font-bold text-sky-700 dark:text-sky-300 block">Jars</span>
                                      <span className="text-xs font-black text-foreground">{orderJars} 💧</span>
                                    </div>
                                    <div className="py-1 px-1.5 rounded-lg bg-white/75 dark:bg-slate-900/60 border border-black/5 dark:border-white/10">
                                      <span className="text-[9px] font-bold text-amber-700 dark:text-amber-300 block">Empty</span>
                                      <span className="text-xs font-black text-foreground">{order.empty_jars_collected ?? 0} 🔄</span>
                                    </div>
                                    <div className="py-1 px-1.5 rounded-lg bg-white/75 dark:bg-slate-900/60 border border-black/5 dark:border-white/10">
                                      <span className="text-[9px] font-bold text-emerald-700 dark:text-emerald-300 block">Amount</span>
                                      <span className="text-xs font-black text-foreground">{formatCurrency(order.total_amount)}</span>
                                    </div>
                                  </div>

                                  {/* Action button if pending */}
                                  {!isDelivered ? (
                                    <div className="pt-0.5">
                                      <Button
                                        size="sm"
                                        onClick={() => openDeliverModal(order, staff.id)}
                                        className="w-full h-9 text-xs font-black bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl shadow-md active:scale-95"
                                      >
                                        <CheckCircle2 className="h-4 w-4 mr-1.5" />
                                        ডেলিভারি কনফার্ম করুন (Mark Delivered)
                                      </Button>
                                    </div>
                                  ) : (
                                    <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-500/10 px-3 py-1.5 rounded-xl flex-wrap">
                                      <span className="flex items-center gap-1">
                                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                        ডেলিভারি দেওয়া হয়েছে
                                        {(order.delivered_at || order.updated_at) && (
                                          <span className="ml-1 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-mono">
                                            {formatISTTime(order.delivered_at || order.updated_at)}
                                          </span>
                                        )}
                                      </span>
                                      <span>আদায়: {formatCurrency(order.amount_paid || 0)}</span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {/* =========================================================================
          TAB 2: STAFF DIRECTORY, SALARY & PERMISSIONS
          ========================================================================= */}
      {activeTab === "directory" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
              System Staff Accounts ({staffList.length})
            </span>
            <Button
              size="sm"
              onClick={() => setIsCreateModalOpen(true)}
              className="gap-1.5 text-xs font-bold"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Staff Member
            </Button>
          </div>

          {isLoadingStaff ? (
            <div className="py-12 text-center text-xs text-muted-foreground">
              Loading staff accounts...
            </div>
          ) : staffList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-12 text-center space-y-3">
              <p className="text-sm font-semibold text-foreground">No Staff Accounts Provisioned Yet</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Click &ldquo;Add Staff Member&rdquo; to create Supabase login credentials for delivery drivers and counter staff.
              </p>
              <Button size="sm" onClick={() => setIsCreateModalOpen(true)} className="gap-2">
                <Plus className="h-4 w-4" />
                Provision First Staff Account
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {staffList.map((staff) => {
                const isOwner = staff.role === "owner";

                return (
                  <Card
                    key={staff.id}
                    className={`border-border shadow-xs transition-all ${
                      isOwner ? "border-primary/40 bg-primary/5" : "bg-card"
                    } ${!staff.is_active ? "opacity-60" : ""}`}
                  >
                    <CardHeader className="p-5 pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge
                              variant={isOwner ? "primary" : "secondary"}
                              className="text-[10px] font-bold uppercase tracking-wider"
                            >
                              {isOwner ? "Full Owner" : "Operational Staff"}
                            </Badge>
                            {!staff.is_active && (
                              <Badge variant="destructive" className="text-[10px]">
                                Deactivated
                              </Badge>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-foreground">
                            {staff.full_name}
                          </h3>
                        </div>

                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          {isOwner ? <ShieldCheck className="h-5 w-5 text-primary" /> : <Truck className="h-4 w-4" />}
                        </span>
                      </div>
                    </CardHeader>

                    <CardContent className="p-5 pt-0 space-y-4">
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <p className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-primary" />
                          {staff.phone}
                        </p>
                        {staff.email && (
                          <p className="flex items-center gap-1.5 truncate">
                            <Mail className="h-3.5 w-3.5 text-primary" />
                            {staff.email}
                          </p>
                        )}
                        {!isOwner && (
                          <p className="flex items-center gap-1.5 text-foreground font-semibold">
                            <CreditCard className="h-3.5 w-3.5 text-emerald-500" />
                            Salary: {formatCurrency(staff.salary_amount)} / {staff.salary_type.toLowerCase()}
                          </p>
                        )}
                      </div>

                      {/* Staff Login PIN Card */}
                      {!isOwner && (
                        <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
                          <div className="flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300">
                            <Key className="h-3.5 w-3.5" />
                            <span>Staff Login PIN:</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-xs sm:text-sm tracking-widest px-2 py-0.5 rounded-lg bg-card border border-border">
                              {staff.login_pin || "123456"}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPinStaff(staff);
                                setEditPinValue(staff.login_pin || "123456");
                              }}
                              className="text-[11px] font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 cursor-pointer"
                            >
                              Change PIN
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Modular Permissions Matrix */}
                      <div className="space-y-2 pt-2 border-t border-border/60">
                        <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                          <span className="flex items-center gap-1.5">
                            <Key className="h-3.5 w-3.5 text-primary" />
                            Module Access Rights
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5">
                            {isOwner || staff.can_pos ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                            )}
                            <span className={isOwner || staff.can_pos ? "text-foreground font-medium" : "text-muted-foreground"}>
                              POS Counter
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {isOwner || staff.can_warehouse ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                            )}
                            <span className={isOwner || staff.can_warehouse ? "text-foreground font-medium" : "text-muted-foreground"}>
                              Warehouse & Stock
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {isOwner || staff.can_manage_customers ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                            )}
                            <span className={isOwner || staff.can_manage_customers ? "text-foreground font-medium" : "text-muted-foreground"}>
                              Customers
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {isOwner || staff.can_manage_orders ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground/40 shrink-0" />
                            )}
                            <span className={isOwner || staff.can_manage_orders ? "text-foreground font-medium" : "text-muted-foreground"}>
                              Orders & Dispatch
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      {!isOwner && (
                        <div className="pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(staff)}
                            className="h-8 text-xs gap-1.5"
                          >
                            <Edit className="h-3.5 w-3.5" />
                            Edit Access & Salary
                          </Button>

                          <div className="flex items-center gap-1.5">
                            <Button
                              variant={staff.is_active ? "ghost" : "outline"}
                              size="sm"
                              onClick={() => handleToggleActive(staff)}
                              className={`h-8 text-xs ${
                                staff.is_active ? "text-rose-500 hover:text-rose-600" : "text-emerald-600"
                              }`}
                            >
                              {staff.is_active ? "Deactivate" : "Activate"}
                            </Button>

                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setStaffToDelete(staff)}
                              className="h-8 text-xs gap-1.5 border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              title="Permanently delete this staff sign-in"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </Button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB 3: WORK & PAYROLL (Full Piece-Rate Ledger, Advances & Payouts)
          ========================================================================= */}
      {activeTab === "payroll" && (
        <div className="pt-1">
          <PayrollPage />
        </div>
      )}

      {/* DIRECT DELIVERY CONFIRMATION MODAL */}
      <Dialog
        isOpen={Boolean(orderToDeliver)}
        onClose={() => !isDelivering && setOrderToDeliver(null)}
        className="max-w-md"
      >
        {orderToDeliver && (
          <form onSubmit={handleConfirmDelivery} className="p-4 sm:p-6 space-y-4">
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

              {/* Staff Selector */}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Delivered by Staff *
                </label>
                <select
                  value={deliverStaffId}
                  onChange={(e) => setDeliverStaffId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background p-2 text-xs text-foreground font-semibold"
                  required
                >
                  <option value="">-- Choose Staff Member --</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name}
                    </option>
                  ))}
                </select>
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
                  placeholder="e.g. Delivered to reception, empty jars collected"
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
                Staff: <span className="font-bold text-foreground">{returnStaffName}</span>
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border-2 border-amber-200 dark:border-amber-800/60 space-y-2">
              <label className="text-xs font-black text-foreground flex items-center justify-between">
                <span>Number of Jars Unloaded *</span>
                <span className="text-[10px] text-amber-700 dark:text-amber-300 font-bold">কতগুলি জার জমা হবে</span>
              </label>

              <div className="flex items-center justify-between bg-card dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-1 shadow-xs">
                <button
                  type="button"
                  onClick={() => setReturnQty(Math.max(1, returnQty - 1))}
                  className="h-9 w-9 rounded-lg bg-muted hover:bg-muted/80 text-foreground flex items-center justify-center font-black text-lg active:scale-95 cursor-pointer"
                >
                  -
                </button>
                <div className="text-center">
                  <span className="text-lg font-black text-foreground">{returnQty}</span>
                  <span className="text-[10px] text-muted-foreground block -mt-1">Jars (জার)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setReturnQty(returnQty + 1)}
                  className="h-9 w-9 rounded-lg bg-amber-500 hover:bg-amber-600 text-white flex items-center justify-center font-black text-lg shadow-xs active:scale-95 cursor-pointer"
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
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border transition-all cursor-pointer active:scale-95 ${
                      returnQty === preset
                        ? "bg-amber-500 text-white border-amber-400 shadow-xs"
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

      {/* Modal 1: Create New Staff Member */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Provision New Staff Account
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Creates Supabase login credentials and initializes permissions.
                </p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateStaff} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-foreground">Full Name *</label>
                    <span className="text-[10px] text-muted-foreground">Min. 2 characters</span>
                  </div>
                  <Input
                    placeholder="e.g. Ramesh Kumar"
                    value={newFullName}
                    onChange={(e) => {
                      setNewFullName(e.target.value);
                      if (e.target.value.trim().length >= 2) setCreateErrors((p) => ({ ...p, fullName: undefined }));
                    }}
                    error={createErrors.fullName}
                    className="text-xs"
                  />
                  <ExistingNameHint
                    query={newFullName}
                    items={staffList.map((st) => ({
                      id: st.id,
                      name: st.full_name || "Staff",
                      phone: st.phone || null,
                      subtitle: st.role || null,
                    }))}
                    entityLabel="staff"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-foreground">Phone Number *</label>
                    <span className="text-[10px] text-muted-foreground">Min. 6 digits</span>
                  </div>
                  <Input
                    placeholder="e.g. 9845012345 or 676878"
                    value={newPhone}
                    onChange={(e) => {
                      setNewPhone(e.target.value);
                      if (e.target.value.trim().length >= 6) setCreateErrors((p) => ({ ...p, phone: undefined }));
                    }}
                    error={createErrors.phone}
                    className="text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-foreground flex items-center gap-1.5">
                      <Key className="h-3.5 w-3.5 text-amber-500" />
                      <span>6-Digit Login PIN *</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const randomPin = Math.floor(100000 + Math.random() * 900000).toString();
                        setNewPin(randomPin);
                        setCreateErrors((p) => ({ ...p, pin: undefined }));
                      }}
                      className="text-[10px] font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 cursor-pointer"
                    >
                      🎲 Generate PIN
                    </button>
                  </div>
                  <Input
                    placeholder="e.g. 123456"
                    value={newPin}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                      setNewPin(v);
                      if (v.length === 6) setCreateErrors((p) => ({ ...p, pin: undefined }));
                    }}
                    error={createErrors.pin}
                    maxLength={6}
                    className="text-xs font-mono font-bold tracking-widest text-center"
                  />
                  {!createErrors.pin && (
                    <span className="text-[10px] text-muted-foreground block">
                      Staff logs in by selecting their name and this 6-digit PIN.
                    </span>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">Login Email (Optional)</label>
                  <Input
                    type="email"
                    placeholder="Leave blank for auto-generated"
                    value={newEmail}
                    onChange={(e) => {
                      setNewEmail(e.target.value);
                      if (createErrors.email) setCreateErrors((p) => ({ ...p, email: undefined }));
                    }}
                    error={createErrors.email}
                    leftIcon={<Mail className="h-3.5 w-3.5" />}
                    className="text-xs"
                  />
                  {!createErrors.email && (
                    <span className="text-[10px] text-muted-foreground block">
                      Auto-defaults to phone if empty.
                    </span>
                  )}
                </div>
              </div>

              {/* Piece-Rate Note (No fixed monthly salary) */}
              <div className="rounded-xl border border-sky-200 dark:border-sky-700/50 bg-sky-50 dark:bg-sky-950/30 p-2.5 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                Staff pay is calculated per <strong>Jar Delivery</strong>, <strong>Petty Delivery</strong> &amp; <strong>Refilling</strong> in <strong>Staff Work &amp; Payroll</strong>.
              </div>

              {/* Modular Permissions Assignment */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <label className="text-xs font-semibold text-foreground block">
                  Assign Module Permissions
                </label>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCanOrders}
                      onChange={(e) => setNewCanOrders(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <span>Orders & Deliveries</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCanPos}
                      onChange={(e) => setNewCanPos(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <span>POS Counter</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCanCustomers}
                      onChange={(e) => setNewCanCustomers(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <span>Manage Customers</span>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCanWarehouse}
                      onChange={(e) => setNewCanWarehouse(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <span>Warehouse Stock</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsCreateModalOpen(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isSubmitting} className="gap-2">
                  <UserPlus className="h-4 w-4" />
                  {isSubmitting ? "Provisioning..." : "Create Staff Account"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Edit Access Rights & Salary */}
      {isEditModalOpen && selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Edit Access & Compensation
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Update rights and salary for {selectedStaff.full_name}
                </p>
              </div>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-muted-foreground hover:text-foreground text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-2">
                <label className="font-semibold text-foreground block">
                  Permissions Matrix
                </label>
                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canManageOrders}
                      onChange={(e) => setCanManageOrders(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <div>
                      <span className="font-semibold block text-foreground">Orders & Deliveries</span>
                      <span className="text-[10px] text-muted-foreground">Deliver orders, collect empty jars</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canPos}
                      onChange={(e) => setCanPos(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <div>
                      <span className="font-semibold block text-foreground">POS Counter Sale</span>
                      <span className="text-[10px] text-muted-foreground">Cash/UPI sales at water shop</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canWarehouse}
                      onChange={(e) => setCanWarehouse(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <div>
                      <span className="font-semibold block text-foreground">Warehouse & Godown</span>
                      <span className="text-[10px] text-muted-foreground">Stock receipts, scrap & washing cycle</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 p-2 rounded-lg border border-border hover:bg-muted/30 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canManageCustomers}
                      onChange={(e) => setCanManageCustomers(e.target.checked)}
                      className="rounded border-border text-primary"
                    />
                    <div>
                      <span className="font-semibold block text-foreground">Customers & Khata</span>
                      <span className="text-[10px] text-muted-foreground">Create accounts & edit special prices</span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Piece-Rate Info */}
              <div className="rounded-xl border border-sky-200 dark:border-sky-700/50 bg-sky-50 dark:bg-sky-950/30 p-2.5 text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                Pay rates for Jar Delivery, Petty Delivery &amp; Refilling can be customized per person on the <strong>Payroll</strong> page.
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-4 border-t border-border">
              {selectedStaff.role !== "owner" ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const target = selectedStaff;
                    setIsEditModalOpen(false);
                    setStaffToDelete(target);
                  }}
                  className="gap-1.5 border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Staff
                </Button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={handleSavePermissions}>
                  Save Changes
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Edit 6-Digit Staff PIN */}
      {editingPinStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Key className="h-4 w-4 text-amber-500" />
                  <span>Update Staff Login PIN</span>
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Set 6-digit login PIN for {editingPinStaff.full_name}
                </p>
              </div>
              <button
                onClick={() => setEditingPinStaff(null)}
                className="text-muted-foreground hover:text-foreground text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdatePin} noValidate className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-foreground">6-Digit PIN *</label>
                  <button
                    type="button"
                    onClick={() => {
                      const randomPin = Math.floor(100000 + Math.random() * 900000).toString();
                      setEditPinValue(randomPin);
                      setPinError("");
                    }}
                    className="text-[10px] font-bold text-sky-600 hover:text-sky-700 dark:text-sky-400 cursor-pointer"
                  >
                    🎲 Generate PIN
                  </button>
                </div>
                <Input
                  type="text"
                  maxLength={6}
                  value={editPinValue}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setEditPinValue(v);
                    if (v.length === 6) setPinError("");
                  }}
                  error={pinError}
                  placeholder="e.g. 123456"
                  className="text-center font-mono font-black text-lg tracking-widest h-12"
                  autoFocus
                />
                {!pinError && (
                  <p className="text-[11px] text-muted-foreground text-center">
                    Staff member will enter this 6-digit PIN on the Staff Login tab to sign in.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingPinStaff(null)}
                  disabled={isUpdatingPin}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isUpdatingPin}
                  className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
                >
                  {isUpdatingPin ? "Updating..." : "Save PIN"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Staff Confirmation */}
      {staffToDelete && (
        <ConfirmDialog
          isOpen={Boolean(staffToDelete)}
          onClose={() => !isDeletingStaff && setStaffToDelete(null)}
          onConfirm={handleDeleteStaff}
          title={`Delete ${staffToDelete.full_name}?`}
          description="This permanently removes the staff sign-in and 6-digit PIN. Delivery, order, and payment history is preserved in the ledger. If the account has recorded history, the database will refuse deletion — deactivate it instead."
          confirmLabel="Delete Staff"
          variant="destructive"
          isLoading={isDeletingStaff}
        />
      )}
    </div>
  );
}
