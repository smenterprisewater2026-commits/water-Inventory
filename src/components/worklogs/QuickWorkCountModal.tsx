"use client";

import * as React from "react";
import { Truck, Package, CheckCircle2, ArrowRight } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import {
  getMyWorkLogForDate,
  upsertStaffWorkLog,
} from "@/modules/worklogs/worklog.service";
import { getISTDateString } from "@/lib/ist";

export type QuickWorkKind = "JAR_DELIVERY" | "PETTY_DELIVERY";

interface QuickWorkCountModalProps {
  isOpen: boolean;
  onClose: () => void;
  kind: QuickWorkKind;
  onSuccess: () => Promise<void> | void;
}

/**
 * Clean, number-only popup matching RefillJarsModal's visual feel.
 * No vendor selector — strictly for logging Jar Delivery or Petty Delivery counts.
 */
export function QuickWorkCountModal({
  isOpen,
  onClose,
  kind,
  onSuccess,
}: QuickWorkCountModalProps) {
  const { addToast } = useToast();
  const isJar = kind === "JAR_DELIVERY";
  const label = isJar ? "Jar Delivery (জার ডেলিভারি)" : "Petty Delivery (পেটি ডেলিভারি)";
  const gradient = isJar
    ? "from-sky-500 to-blue-600"
    : "from-amber-500 to-orange-500";
  const Icon = isJar ? Truck : Package;

  const [workDate, setWorkDate] = React.useState(() => getISTDateString());
  const [mode, setMode] = React.useState<"ADD" | "SET">("ADD");
  const [qty, setQty] = React.useState(1);
  const [currentCounts, setCurrentCounts] = React.useState({
    jar: 0,
    petty: 0,
    refill: 0,
    notes: "",
  });
  const [isLoading, setIsLoading] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  useSubmitLoadingSync(
    isSaving,
    isJar ? "Saving Jar Delivery..." : "Saving Petty Delivery...",
    "সংখ্যা সংরক্ষণ হচ্ছে..."
  );

  const loadForDate = React.useCallback(async (dateStr: string) => {
    setIsLoading(true);
    try {
      const res = await getMyWorkLogForDate(dateStr);
      if (res.success && res.data?.log) {
        setCurrentCounts({
          jar: res.data.log.delivery_count ?? 0,
          petty: res.data.log.petty_delivery_count ?? 0,
          refill: res.data.log.refilling_count ?? 0,
          notes: res.data.log.notes ?? "",
        });
      } else {
        setCurrentCounts({ jar: 0, petty: 0, refill: 0, notes: "" });
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    const today = getISTDateString();
    setWorkDate(today);
    setMode("ADD");
    setQty(1);
    void loadForDate(today);
  }, [isOpen, kind, loadForDate]);

  const currentVal = isJar ? currentCounts.jar : currentCounts.petty;
  const safeQty = Math.max(0, Math.round(qty || 0));
  const nextVal = mode === "ADD" ? currentVal + safeQty : safeQty;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "ADD" && safeQty <= 0) {
      addToast({
        type: "error",
        title: "Invalid Number",
        message: "Please enter at least 1.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await upsertStaffWorkLog({
        workDate,
        jarDeliveryCount: isJar ? nextVal : currentCounts.jar,
        pettyDeliveryCount: isJar ? currentCounts.petty : nextVal,
        refillingCount: currentCounts.refill,
        notes: currentCounts.notes || null,
      });

      if (!res.success) {
        addToast({
          type: "error",
          title: "Save Failed",
          message: res.error || "Could not save count.",
        });
        return;
      }

      addToast({
        type: "success",
        title: `${isJar ? "Jar Delivery" : "Petty Delivery"} Saved!`,
        message: `${workDate}: ${currentVal} → ${nextVal}`,
      });
      onClose();
      await onSuccess();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={() => !isSaving && onClose()}
      title={label}
      description="Quick number entry • saves straight to your Salary Ledger"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {/* Live Today Card */}
        <div className="grid grid-cols-2 gap-2 text-center text-white">
          <div className={`rounded-2xl bg-gradient-to-br ${gradient} p-3 shadow-sm`}>
            <span className="text-[10px] font-black uppercase text-white/85 block">
              Saved ({workDate})
            </span>
            <span className="text-2xl font-black tabular-nums block mt-0.5">
              {isLoading ? "…" : currentVal}
            </span>
          </div>
          <div className="rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 p-3 shadow-sm">
            <span className="text-[10px] font-black uppercase text-emerald-100 block">
              After Save
            </span>
            <span className="text-2xl font-black tabular-nums block mt-0.5">
              {isLoading ? "…" : nextVal}
            </span>
          </div>
        </div>

        {/* Date Picker */}
        <Input
          label="Date (তারিখ - IST)"
          type="date"
          value={workDate}
          onChange={(e) => {
            setWorkDate(e.target.value);
            if (e.target.value) void loadForDate(e.target.value);
          }}
          required
        />

        {/* Add vs Set Exact Toggle */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-muted">
          <button
            type="button"
            onClick={() => {
              setMode("ADD");
              setQty(1);
            }}
            className={`h-9 rounded-lg text-xs font-black cursor-pointer transition-all ${
              mode === "ADD"
                ? `bg-gradient-to-r ${gradient} text-white shadow-xs`
                : "text-muted-foreground"
            }`}
          >
            + Add More
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("SET");
              setQty(currentVal);
            }}
            className={`h-9 rounded-lg text-xs font-black cursor-pointer transition-all ${
              mode === "SET"
                ? "bg-indigo-600 text-white shadow-xs"
                : "text-muted-foreground"
            }`}
          >
            = Set Exact
          </button>
        </div>

        {/* Stepper & Quick Presets */}
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(mode === "SET" ? 0 : 1, q - 1))}
              className="h-11 w-11 rounded-xl bg-muted font-black text-lg cursor-pointer"
            >
              −
            </button>
            <Input
              type="number"
              min={mode === "SET" ? 0 : 1}
              value={qty}
              onChange={(e) =>
                setQty(Math.max(mode === "SET" ? 0 : 1, parseInt(e.target.value, 10) || 0))
              }
              className="h-11 text-center text-lg font-black flex-1"
            />
            <button
              type="button"
              onClick={() => setQty((q) => q + 1)}
              className={`h-11 w-11 rounded-xl bg-gradient-to-r ${gradient} text-white font-black text-lg cursor-pointer`}
            >
              +
            </button>
          </div>

          <div className="flex gap-1.5 flex-wrap">
            {[1, 2, 5, 10, 20].map((n) => (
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
          </div>
        </div>

        {/* Live Preview */}
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700/60 p-2.5 flex items-center justify-center gap-2 text-xs font-black text-emerald-900 dark:text-emerald-200">
          <span>Current: {currentVal}</span>
          <ArrowRight className="h-3.5 w-3.5 text-emerald-600" />
          <span>New: {nextVal}</span>
        </div>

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
            disabled={isSaving || isLoading}
            className={`flex-1 h-11 rounded-xl bg-gradient-to-r ${gradient} text-white font-black text-xs gap-1.5 cursor-pointer`}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{mode === "ADD" ? `Add +${safeQty}` : `Set to ${safeQty}`}</span>
            <Icon className="h-3.5 w-3.5" />
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
