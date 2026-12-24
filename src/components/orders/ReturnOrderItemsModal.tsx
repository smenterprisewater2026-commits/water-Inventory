"use client";

import * as React from "react";
import { RotateCcw, Plus, Minus, Package, CheckCircle2 } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { updateOrder } from "@/modules/orders/order.service";
import { OrderItem, OrderRecord } from "@/modules/orders/order.schema";
import { formatCurrency } from "@/lib/utils";

interface ReturnOrderItemsModalProps {
  order: OrderRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onReturned: () => Promise<void> | void;
}

export function ReturnOrderItemsModal({
  order,
  isOpen,
  onClose,
  onReturned,
}: ReturnOrderItemsModalProps) {
  const { addToast } = useToast();
  const [returnCounts, setReturnCounts] = React.useState<Record<string, number>>({});
  const [returnNote, setReturnNote] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  useSubmitLoadingSync(
    isSaving,
    "Processing Return...",
    "মাল স্টকে জমা ও হিসাব সমন্বয় হচ্ছে..."
  );

  React.useEffect(() => {
    if (!isOpen || !order) return;
    const init: Record<string, number> = {};
    (order.items || []).forEach((it) => {
      init[it.product_id] = 0;
    });
    setReturnCounts(init);
    setReturnNote("");
  }, [isOpen, order]);

  if (!order) return null;

  const originalItems = order.items || [];
  const totalReturnedQty = originalItems.reduce(
    (s, it) => s + Math.max(0, returnCounts[it.product_id] || 0),
    0
  );
  const totalReturnedValue = Math.round(
    originalItems.reduce(
      (s, it) => s + Math.max(0, returnCounts[it.product_id] || 0) * Number(it.unit_price || 0),
      0
    ) * 100
  ) / 100;
  const newOrderTotal = Math.max(
    0,
    Math.round((Number(order.total_amount || 0) - totalReturnedValue) * 100) / 100
  );
  const remainingItems = originalItems.filter(
    (it) => it.quantity - (returnCounts[it.product_id] || 0) > 0
  );
  const isFullReturn = remainingItems.length === 0 && totalReturnedQty > 0;

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (totalReturnedQty <= 0) {
      addToast({
        type: "error",
        title: "No Items Selected",
        message: "Select at least 1 returned bottle or jar.",
      });
      return;
    }

    if (isFullReturn) {
      addToast({
        type: "error",
        title: "Cannot Return 100% via Edit",
        message: "To return every single item, keep at least 1 unit or cancel the order from Orders.",
      });
      return;
    }

    const updatedItems: OrderItem[] = remainingItems.map((it) => {
      const nextQty = it.quantity - (returnCounts[it.product_id] || 0);
      return {
        product_id: it.product_id,
        product_name: it.product_name,
        quantity: nextQty,
        unit_price: Number(it.unit_price || 0),
        gst_rate: 0,
        tax_amount: 0,
        total_amount: Math.round(nextQty * Number(it.unit_price || 0) * 100) / 100,
        is_reusable_jar: Boolean(it.is_reusable_jar),
      };
    });

    const returnedSummary = originalItems
      .filter((it) => (returnCounts[it.product_id] || 0) > 0)
      .map((it) => `${returnCounts[it.product_id]}× ${it.product_name}`)
      .join(", ");

    const mergedNotes = [
      (order.notes || "").trim(),
      `[RETURN: ${returnedSummary}${returnNote.trim() ? ` - ${returnNote.trim()}` : ""}]`,
    ]
      .filter(Boolean)
      .join(" | ");

    setIsSaving(true);
    try {
      const res = await updateOrder({
        order_id: order.id,
        delivery_date: order.delivery_date,
        delivery_address: order.delivery_address || "Customer Address",
        assigned_staff_id: order.assigned_staff_id || null,
        notes: mergedNotes,
        payment_status: order.payment_status === "PAID" ? "PAID" : "UNPAID",
        payment_method: "CASH",
        items: updatedItems,
      });

      if (!res.success || !res.data) {
        addToast({
          type: "error",
          title: "Return Failed",
          message: res.error || "Could not process product return.",
        });
        return;
      }

      addToast({
        type: "success",
        title: "Return Processed! (মাল ফেরত সম্পন্ন)",
        message: `Returned ${returnedSummary} (−${formatCurrency(totalReturnedValue)}). Stock & balance updated automatically!`,
      });
      onClose();
      await onReturned();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => !isSaving && onClose()}
      title={`Return Items — #${order.order_number.slice(-6)}`}
      description="Returned qty is added back to stock & money is auto-adjusted"
    >
      <form onSubmit={handleConfirmReturn} className="space-y-3.5">
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/70 p-2.5 flex items-center justify-between text-xs font-bold text-amber-900 dark:text-amber-200">
          <span className="truncate">{order.customer_name}</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${order.payment_status === "PAID" ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"}`}>
            {order.payment_status === "PAID" ? "PAID" : "UNPAID"}
          </span>
        </div>

        {/* Item Return Cards */}
        <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-0.5">
          {originalItems.map((it) => {
            const ret = returnCounts[it.product_id] || 0;
            const keepQty = it.quantity - ret;
            const credit = Math.round(ret * Number(it.unit_price || 0) * 100) / 100;

            return (
              <div
                key={it.product_id}
                className={`rounded-2xl border-2 p-3 space-y-2 transition-all ${
                  ret > 0
                    ? "border-amber-400 bg-amber-50/90 dark:bg-amber-950/40 dark:border-amber-600"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1a2335]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Package className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                      <span className="font-black text-sm text-foreground truncate">
                        {it.product_name}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-muted-foreground mt-0.5">
                      Delivered: <strong>{it.quantity}</strong> @ {formatCurrency(it.unit_price)}
                      {ret > 0 && (
                        <span className="text-emerald-700 dark:text-emerald-400 font-black ml-2">
                          → Kept: {keepQty}
                        </span>
                      )}
                    </div>
                  </div>
                  {ret > 0 && (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500 text-white text-[11px] font-black shrink-0 tabular-nums">
                      −{formatCurrency(credit)}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-300">
                    Return Qty (ফেরত)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setReturnCounts((prev) => ({
                          ...prev,
                          [it.product_id]: Math.max(0, (prev[it.product_id] || 0) - 1),
                        }))
                      }
                      disabled={ret <= 0}
                      className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 flex items-center justify-center font-black disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={it.quantity}
                      value={ret}
                      onChange={(e) => {
                        const val = Math.min(it.quantity, Math.max(0, parseInt(e.target.value, 10) || 0));
                        setReturnCounts((prev) => ({ ...prev, [it.product_id]: val }));
                      }}
                      className="w-14 h-9 text-center rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-white dark:bg-[#111827] font-black text-sm"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setReturnCounts((prev) => ({
                          ...prev,
                          [it.product_id]: Math.min(it.quantity, (prev[it.product_id] || 0) + 1),
                        }))
                      }
                      disabled={ret >= it.quantity}
                      className="h-9 w-9 rounded-xl bg-amber-500 text-white flex items-center justify-center font-black disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Auto-Adjustment Summary */}
        <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 space-y-1.5 shadow-sm text-xs">
          <div className="flex justify-between text-sky-100 font-semibold">
            <span>Original Order Total:</span>
            <span className="font-black text-white tabular-nums">{formatCurrency(order.total_amount)}</span>
          </div>
          <div className="flex justify-between text-amber-200 font-bold">
            <span>Returned ({totalReturnedQty} pcs → +Stock):</span>
            <span className="font-black tabular-nums">−{formatCurrency(totalReturnedValue)}</span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-white/25 text-sm font-black">
            <span>New Order Total:</span>
            <span className="tabular-nums">{formatCurrency(newOrderTotal)}</span>
          </div>
          {totalReturnedValue > 0 && (
            <div className="text-[10px] font-bold text-emerald-200 flex items-center gap-1 pt-0.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {order.payment_status === "PAID"
                ? `Customer refund / credit adjustment: ${formatCurrency(totalReturnedValue)}`
                : `Customer due automatically reduced by ${formatCurrency(totalReturnedValue)}`}
            </div>
          )}
        </div>

        <Input
          label="Return Reason (Optional)"
          value={returnNote}
          onChange={(e) => setReturnNote(e.target.value)}
          placeholder="e.g. Damaged cap / customer returned extra bottles"
        />

        <div className="flex items-center gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSaving}
            className="h-11 px-4 rounded-xl text-xs font-bold"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isSaving || totalReturnedQty <= 0}
            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-black text-xs gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            {isSaving ? "Processing..." : `Confirm Return (+${totalReturnedQty} Stock)`}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
