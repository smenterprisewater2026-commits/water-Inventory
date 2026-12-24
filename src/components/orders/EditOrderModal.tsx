"use client";

import * as React from "react";
import { Plus, Minus, Trash2, Save, Pencil } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { updateOrder } from "@/modules/orders/order.service";
import { OrderItem, OrderRecord } from "@/modules/orders/order.schema";
import { ProductRecord } from "@/modules/products/product.schema";
import { StaffRecord } from "@/modules/staff/staff.schema";
import { formatCurrency } from "@/lib/utils";

interface EditOrderModalProps {
  order: OrderRecord | null;
  products: ProductRecord[];
  staffList?: StaffRecord[];
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

interface EditableRow {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  is_reusable_jar: boolean;
}

export function EditOrderModal({
  order,
  products,
  staffList = [],
  isOpen,
  onClose,
  onSaved,
}: EditOrderModalProps) {
  const { addToast } = useToast();
  const [deliveryDate, setDeliveryDate] = React.useState("");
  const [deliveryAddress, setDeliveryAddress] = React.useState("");
  const [assignedStaffId, setAssignedStaffId] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [paymentStatus, setPaymentStatus] = React.useState<"UNPAID" | "PAID">("UNPAID");
  const [paymentMethod, setPaymentMethod] = React.useState<"CASH" | "UPI" | "BANK_TRANSFER">("CASH");
  const [rows, setRows] = React.useState<EditableRow[]>([]);
  const [isSaving, setIsSaving] = React.useState(false);

  useSubmitLoadingSync(
    isSaving,
    "Updating Order...",
    "অর্ডার ও হিসাব আপডেট হচ্ছে..."
  );

  React.useEffect(() => {
    if (!order || !isOpen) return;
    setDeliveryDate(order.delivery_date || new Date().toISOString().split("T")[0]);
    setDeliveryAddress(order.delivery_address || "");
    setAssignedStaffId(order.assigned_staff_id || "");
    setNotes(order.notes || "");
    setPaymentStatus(order.payment_status === "PAID" ? "PAID" : "UNPAID");
    setPaymentMethod("CASH");
    setRows(
      (order.items || []).map((item) => ({
        product_id: item.product_id,
        product_name: item.product_name || "Product",
        quantity: Number(item.quantity) || 1,
        unit_price: Number(item.unit_price) || 0,
        is_reusable_jar: Boolean(item.is_reusable_jar),
      }))
    );
  }, [order, isOpen]);

  if (!order) return null;

  const isDelivered =
    order.status === "DELIVERED" || order.status === "PARTIALLY_DELIVERED";

  const totalAmount = rows.reduce(
    (sum, r) => sum + Number(r.quantity || 0) * Number(r.unit_price || 0),
    0
  );

  const handleUpdateQty = (idx: number, nextQty: number) => {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, quantity: Math.max(1, nextQty) } : r))
    );
  };

  const handleUpdatePrice = (idx: number, nextPrice: number) => {
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx ? { ...r, unit_price: Math.max(0, isNaN(nextPrice) ? 0 : nextPrice) } : r
      )
    );
  };

  const handleRemoveRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleAddProduct = () => {
    const usedIds = new Set(rows.map((r) => r.product_id));
    const available = products.find((p) => !usedIds.has(p.id)) || products[0];
    if (!available) return;
    if (usedIds.has(available.id)) {
      addToast({
        type: "warning",
        title: "Product Already Added",
        message: "All catalog products are already in this order. Edit their quantity instead.",
      });
      return;
    }
    setRows((prev) => [
      ...prev,
      {
        product_id: available.id,
        product_name: available.name,
        quantity: 1,
        unit_price: Number(available.default_sale_price || 0),
        is_reusable_jar: Boolean(available.is_reusable_jar),
      },
    ]);
  };

  const handleChangeProduct = (idx: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              product_id: prod.id,
              product_name: prod.name,
              unit_price: Number(prod.default_sale_price || 0),
              is_reusable_jar: Boolean(prod.is_reusable_jar),
            }
          : r
      )
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rows.length === 0) {
      addToast({
        type: "error",
        title: "Add at least 1 product",
        message: "An order must contain at least one product item.",
      });
      return;
    }

    const items: OrderItem[] = rows.map((r) => ({
      product_id: r.product_id,
      product_name: r.product_name,
      quantity: Math.max(1, Math.round(r.quantity)),
      unit_price: Math.max(0, Number(r.unit_price)),
      gst_rate: 0,
      tax_amount: 0,
      total_amount: Math.round(Math.max(1, Math.round(r.quantity)) * Math.max(0, Number(r.unit_price)) * 100) / 100,
      is_reusable_jar: r.is_reusable_jar,
    }));

    setIsSaving(true);
    try {
      const res = await updateOrder({
        order_id: order.id,
        delivery_date: deliveryDate,
        delivery_address: deliveryAddress.trim() || order.delivery_address || "Customer Address",
        assigned_staff_id: assignedStaffId || null,
        notes: notes.trim() || null,
        payment_status: paymentStatus,
        payment_method: paymentMethod,
        items,
      });

      if (!res.success || !res.data) {
        addToast({
          type: "error",
          title: "Order Update Failed",
          message: res.error || "Could not save order changes.",
        });
        return;
      }

      addToast({
        type: "success",
        title: "Order Updated",
        message: `Order #${res.data.order_number} updated to ${formatCurrency(res.data.total_amount)}. Invoice, due balance & stock adjusted automatically.`,
      });

      onClose();
      await onSaved();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => !isSaving && onClose()}
      title={`Edit Order #${order.order_number.slice(-6)}`}
      description={
        isDelivered
          ? "Changes auto-adjust invoice, due balance, jar custody & warehouse stock"
          : "Update items, prices, delivery date, address or driver"
      }
      className="max-w-lg"
    >
      <form onSubmit={handleSave} className="space-y-3">
        {isDelivered && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
            Delivered order edit: stock qty, customer due balance & invoice will update automatically everywhere.
          </div>
        )}

        {/* Date & Driver */}
        <div className="grid grid-cols-2 gap-2.5">
          <Input
            label="Delivery Date"
            type="date"
            value={deliveryDate}
            onChange={(e) => setDeliveryDate(e.target.value)}
            required
          />

          <div className="w-full space-y-1">
            <label className="block text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200">
              Driver / Staff
            </label>
            <select
              value={assignedStaffId}
              onChange={(e) => setAssignedStaffId(e.target.value)}
              className="w-full h-11 sm:h-10 rounded-xl border-2 border-sky-300/90 dark:border-sky-600/60 bg-white dark:bg-slate-950 px-3 text-sm font-bold text-slate-900 dark:text-white"
            >
              <option value="">Self-Pickup / Unassigned</option>
              {staffList.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Address */}
        <Input
          label="Delivery Address"
          value={deliveryAddress}
          onChange={(e) => setDeliveryAddress(e.target.value)}
          placeholder="Customer address"
          required
        />

        {/* Order Items */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200">
              Products & Prices ({rows.length})
            </span>
            <button
              type="button"
              onClick={handleAddProduct}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-sky-500 to-blue-600 text-white text-[11px] font-black cursor-pointer active:scale-95"
            >
              <Plus className="h-3 w-3 stroke-[3]" /> Add Item
            </button>
          </div>

          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div
                key={`${row.product_id}-${idx}`}
                className="rounded-2xl border-2 border-sky-200 dark:border-sky-700/60 bg-white dark:bg-slate-900 p-2.5 space-y-2 shadow-xs"
              >
                <div className="flex items-center gap-2">
                  <select
                    value={row.product_id}
                    onChange={(e) => handleChangeProduct(idx, e.target.value)}
                    className="flex-1 h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-slate-800 px-2.5 text-xs font-bold text-slate-900 dark:text-white min-w-0"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(idx)}
                      className="h-9 w-9 shrink-0 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center cursor-pointer"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  {/* Qty Stepper */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(idx, row.quantity - 1)}
                      className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={row.quantity}
                      onChange={(e) => handleUpdateQty(idx, parseInt(e.target.value, 10) || 1)}
                      className="w-12 h-9 text-center rounded-xl border-2 border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-black text-sm text-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateQty(idx, row.quantity + 1)}
                      className="h-9 w-9 rounded-xl bg-sky-500 text-white font-black flex items-center justify-center cursor-pointer active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Unit Price Input */}
                  <div className="flex items-center gap-1 flex-1 justify-end">
                    <span className="text-xs font-black text-slate-500">₹</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={row.unit_price}
                      onChange={(e) => handleUpdatePrice(idx, parseFloat(e.target.value))}
                      className="w-20 h-9 px-2 text-right rounded-xl border-2 border-sky-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-black text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="text-right min-w-[66px]">
                    <span className="text-xs font-black text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(row.quantity * row.unit_price)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Payment Status Override (PAID <-> UNPAID) */}
        <div className="rounded-2xl border-2 border-sky-200 dark:border-sky-700/60 bg-white dark:bg-slate-900 p-3 space-y-2 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200">
              Payment Status (পেমেন্ট স্ট্যাটাস)
            </span>
            <span
              className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                paymentStatus === "PAID"
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                  : "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
              }`}
            >
              {paymentStatus === "PAID" ? "PAID" : "UNPAID / DUE"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPaymentStatus("UNPAID")}
              className={`h-10 rounded-xl text-xs font-black transition-all cursor-pointer border-2 ${
                paymentStatus === "UNPAID"
                  ? "bg-gradient-to-r from-rose-500 to-red-500 text-white border-rose-600 shadow-sm"
                  : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              }`}
            >
              Unpaid / Due (বাকি)
            </button>
            <button
              type="button"
              onClick={() => setPaymentStatus("PAID")}
              className={`h-10 rounded-xl text-xs font-black transition-all cursor-pointer border-2 ${
                paymentStatus === "PAID"
                  ? "bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-emerald-600 shadow-sm"
                  : "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
              }`}
            >
              Paid (পরিশোধিত)
            </button>
          </div>

          {paymentStatus === "PAID" && (
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as "CASH" | "UPI" | "BANK_TRANSFER")}
              className="w-full h-9 rounded-xl border border-sky-200 dark:border-slate-700 bg-sky-50/40 dark:bg-slate-950 px-3 text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          )}

          {order.payment_status === "PAID" && paymentStatus === "UNPAID" && (
            <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-2">
              Saving will remove the wrong payment record and add {formatCurrency(totalAmount)} back to the customer&apos;s due balance.
            </p>
          )}
        </div>

        {/* Notes */}
        <Input
          label="Notes (Optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Any delivery or edit notes"
        />

        {/* Total Summary Strip */}
        <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Pencil className="h-4 w-4 text-sky-100" />
            <span>Updated Order Total</span>
          </div>
          <span className="text-lg font-black">{formatCurrency(totalAmount)}</span>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSaving}
            className="h-11 px-4 rounded-xl font-bold bg-white"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isSaving || rows.length === 0}
            className="flex-1 h-11 rounded-xl font-black bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-md gap-1.5 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            Save Order Changes
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
