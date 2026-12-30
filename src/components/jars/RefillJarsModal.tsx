"use client";

import * as React from "react";
import { Droplets, ArrowRight, CheckCircle2, Building2 } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import { refillLocalJars, getRefillVendors } from "@/modules/jars/jar.service";

interface RefillJarsModalProps {
  isOpen: boolean;
  onClose: () => void;
  productId?: string;
  productName?: string;
  filledCount: number;
  emptyCount: number;
  defaultLogToWorkLog?: boolean;
  onSuccess: () => Promise<void> | void;
}

export function RefillJarsModal({
  isOpen,
  onClose,
  productId,
  productName = "20ltr local jar",
  filledCount,
  emptyCount,
  defaultLogToWorkLog = true,
  onSuccess,
}: RefillJarsModalProps) {
  const { addToast } = useToast();
  const [qty, setQty] = React.useState(1);
  const [logToWorkLog, setLogToWorkLog] = React.useState(defaultLogToWorkLog);
  const [notes, setNotes] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [vendors, setVendors] = React.useState<Array<{ id: string; name: string }>>([]);
  const [selectedSupplierId, setSelectedSupplierId] = React.useState("");
  const [isLoadingVendors, setIsLoadingVendors] = React.useState(false);

  useSubmitLoadingSync(
    isSaving,
    "Refilling 20L Jars...",
    "খালি জার থেকে ভর্তি স্টকে যোগ হচ্ছে..."
  );

  React.useEffect(() => {
    if (!isOpen) return;
    setQty(emptyCount > 0 ? Math.min(emptyCount, 1) : 1);
    setLogToWorkLog(defaultLogToWorkLog);
    setNotes("");
    setSelectedSupplierId("");

    let active = true;
    setIsLoadingVendors(true);
    getRefillVendors()
      .then((res) => {
        if (active && res.success && res.data) {
          setVendors(res.data);
        }
      })
      .catch(() => {
        // Non-fatal
      })
      .finally(() => {
        if (active) setIsLoadingVendors(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, emptyCount, defaultLogToWorkLog]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emptyCount <= 0) {
      addToast({
        type: "error",
        title: "No Empty Jars",
        message: "There are 0 empty 20L local jars in store right now.",
      });
      return;
    }
    if (qty <= 0 || qty > emptyCount) {
      addToast({
        type: "error",
        title: "Invalid Quantity",
        message: `Enter between 1 and ${emptyCount} empty jars.`,
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await refillLocalJars({
        quantity: qty,
        productId,
        supplierId: selectedSupplierId || undefined,
        logToWorkLog,
        notes: notes.trim() || undefined,
      });

      if (!res.success || !res.data) {
        addToast({
          type: "error",
          title: "Refill Failed",
          message: res.error || "Could not refill jars.",
        });
        return;
      }

      const vendorLabel = res.data.supplierName
        ? ` Added to ${res.data.supplierName} khata.`
        : "";
      addToast({
        type: "success",
        title: "Refill Complete! (রিফিল সম্পন্ন)",
        message: `${res.data.refilled} jars moved to Filled stock. Filled: ${res.data.filled}, Empty: ${res.data.empty}.${vendorLabel}${logToWorkLog ? " Added to Refilling salary log." : ""}`,
      });
      onClose();
      await onSuccess();
    } finally {
      setIsSaving(false);
    }
  };

  const safeQty = Math.min(emptyCount, Math.max(0, qty));
  const nextEmpty = Math.max(0, emptyCount - safeQty);
  const nextFilled = filledCount + safeQty;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => !isSaving && onClose()}
      title="Refill 20L Local Jars (জার রিফিল)"
      description={`${productName} • Move Empty → Filled sellable stock`}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {/* Live 2-Box Stock Display */}
        <div className="grid grid-cols-2 gap-2 text-center text-white">
          <div className="rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 p-3 shadow-sm">
            <span className="text-[10px] font-black uppercase text-amber-100 block">
              Empty (খালি)
            </span>
            <span className="text-2xl font-black tabular-nums block mt-0.5">
              {emptyCount}
            </span>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 p-3 shadow-sm">
            <span className="text-[10px] font-black uppercase text-sky-100 block">
              Filled (ভর্তি)
            </span>
            <span className="text-2xl font-black tabular-nums block mt-0.5">
              {filledCount}
            </span>
          </div>
        </div>

        {emptyCount <= 0 ? (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs font-bold text-amber-900 dark:text-amber-200 text-center">
            No empty 20L local jars available in store right now. Collect empty jars from customers first (or update Empty count in Jar Tracking).
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-foreground">
                  Jars Refilled (কয়টি ভরলেন)
                </label>
                <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400">
                  Max: {emptyCount}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="h-11 w-11 rounded-xl bg-muted font-black text-lg cursor-pointer"
                >
                  −
                </button>
                <Input
                  type="number"
                  min={1}
                  max={emptyCount}
                  value={qty}
                  onChange={(e) =>
                    setQty(Math.min(emptyCount, Math.max(1, parseInt(e.target.value, 10) || 1)))
                  }
                  className="h-11 text-center text-lg font-black flex-1"
                />
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.min(emptyCount, q + 1))}
                  className="h-11 w-11 rounded-xl bg-sky-600 text-white font-black text-lg cursor-pointer"
                >
                  +
                </button>
              </div>

              <div className="flex gap-1.5 flex-wrap">
                {[1, 2, 5, 10, 20]
                  .filter((n) => n <= emptyCount)
                  .map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setQty(n)}
                      className={`flex-1 min-w-[40px] py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                        qty === n
                          ? "bg-sky-600 text-white border-sky-600"
                          : "bg-muted text-foreground border-border"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                <button
                  type="button"
                  onClick={() => setQty(emptyCount)}
                  className="flex-1 min-w-[60px] py-1.5 rounded-xl text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300 cursor-pointer"
                >
                  All ({emptyCount})
                </button>
              </div>
            </div>

            {/* Live After-Refill Preview */}
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700/60 p-2.5 flex items-center justify-center gap-2 text-xs font-black text-emerald-900 dark:text-emerald-200">
              <span>Empty {emptyCount} → {nextEmpty}</span>
              <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
              <span>Filled {filledCount} → {nextFilled}</span>
            </div>

            {/* Vendor / Plant Selection (adds jar fill-up count to vendor khata) */}
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 space-y-1.5">
              <label className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                <Building2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Vendor / Plant (ভেন্ডর বেছে নিন)</span>
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                disabled={isLoadingVendors}
                className="w-full h-10 px-3 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-sm font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">
                  {isLoadingVendors ? "Loading vendors..." : "— Select Vendor (Optional) —"}
                </option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              {selectedSupplierId && (
                <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  +{safeQty} jar fill-up will be added to{" "}
                  {vendors.find((v) => v.id === selectedSupplierId)?.name || "vendor"}&apos;s khata.
                </p>
              )}
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 cursor-pointer text-xs font-bold text-sky-900 dark:text-sky-200">
              <input
                type="checkbox"
                checked={logToWorkLog}
                onChange={(e) => setLogToWorkLog(e.target.checked)}
                className="h-4 w-4 rounded text-sky-600 cursor-pointer"
              />
              <span>Auto-add +{safeQty} to my daily Refilling salary count</span>
            </label>

            <Input
              label="Notes (Optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Morning washing & filling batch"
            />
          </>
        )}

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
            disabled={isSaving || emptyCount <= 0}
            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-black text-xs gap-1.5 cursor-pointer"
          >
            {isSaving ? (
              "Refilling..."
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Confirm Refill (+{safeQty} Filled)</span>
                <Droplets className="h-3.5 w-3.5" />
              </>
            )}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
