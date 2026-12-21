"use client";

import * as React from "react";
import { Truck, Droplets, Package, Plus, Minus, Save, Calendar } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import {
  getMyWorkLogForDate,
  upsertStaffWorkLog,
  WorkRates,
} from "@/modules/worklogs/worklog.service";
import { formatCurrency } from "@/lib/utils";

export function StaffDailyWorkLogCard() {
  const { addToast } = useToast();
  const todayStr = React.useMemo(() => new Date().toISOString().split("T")[0], []);
  const [workDate, setWorkDate] = React.useState(todayStr);
  const [deliveryCount, setDeliveryCount] = React.useState(0);
  const [refillingCount, setRefillingCount] = React.useState(0);
  const [transportCount, setTransportCount] = React.useState(0);
  const [notes, setNotes] = React.useState("");
  const [rates, setRates] = React.useState<WorkRates>({
    deliveryRate: 5,
    refillingRate: 10,
    transportRate: 12,
  });
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);

  useSubmitLoadingSync(isSaving, "Saving Today's Work...", "কাজের হিসাব সংরক্ষণ হচ্ছে...");

  const loadLog = React.useCallback(async (dateStr: string) => {
    setIsLoading(true);
    try {
      const res = await getMyWorkLogForDate(dateStr);
      if (res.success && res.data) {
        setRates(res.data.rates);
        setDeliveryCount(res.data.log?.delivery_count ?? 0);
        setRefillingCount(res.data.log?.refilling_count ?? 0);
        setTransportCount(res.data.log?.transport_count ?? 0);
        setNotes(res.data.log?.notes ?? "");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLog(workDate);
  }, [workDate, loadLog]);

  const totalEarned =
    deliveryCount * rates.deliveryRate +
    refillingCount * rates.refillingRate +
    transportCount * rates.transportRate;

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await upsertStaffWorkLog({
        workDate,
        deliveryCount,
        refillingCount,
        transportCount,
        notes,
      });

      if (!res.success) {
        addToast({
          type: "error",
          title: "Save Failed",
          message: res.error || "Could not save your work log.",
        });
        return;
      }

      addToast({
        type: "success",
        title: "Work Log Saved",
        message: `Saved ${deliveryCount} delivery, ${refillingCount} refilling, ${transportCount} transport for ${workDate}.`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const StepperRow = ({
    label,
    labelBn,
    rate,
    count,
    setCount,
    icon: Icon,
    accentClass,
  }: {
    label: string;
    labelBn: string;
    rate: number;
    count: number;
    setCount: (val: number) => void;
    icon: React.ComponentType<{ className?: string }>;
    accentClass: string;
  }) => (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-2 shadow-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center text-white shrink-0 ${accentClass}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-black text-slate-900 dark:text-white truncate">{label}</p>
          <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
            {labelBn} • {formatCurrency(rate)}/ea
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setCount(Math.max(0, count - 1))}
          className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white flex items-center justify-center cursor-pointer active:scale-95"
        >
          <Minus className="h-4 w-4" />
        </button>
        <input
          type="number"
          min={0}
          value={count}
          onChange={(e) => setCount(Math.max(0, parseInt(e.target.value, 10) || 0))}
          className="w-12 h-9 text-center rounded-xl border-2 border-sky-300 dark:border-slate-600 bg-white dark:bg-slate-950 font-black text-sm text-slate-900 dark:text-white"
        />
        <button
          type="button"
          onClick={() => setCount(count + 1)}
          className="h-9 w-9 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white flex items-center justify-center cursor-pointer active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl border-2 border-sky-300/80 dark:border-slate-700 bg-gradient-to-b from-sky-50 to-white dark:from-slate-900 dark:to-slate-900 overflow-hidden shadow-md">
      {/* Header */}
      <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white px-4 py-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black tracking-tight">Daily Work Log (আজকের কাজ)</h2>
          <p className="text-[10px] text-sky-100 font-medium">
            Log deliveries, refills & transport counts
          </p>
        </div>
        <div className="flex items-center gap-1 bg-white/20 px-2 py-1 rounded-xl">
          <Calendar className="h-3.5 w-3.5 text-white shrink-0" />
          <input
            type="date"
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            className="bg-transparent text-[11px] font-black text-white focus:outline-none w-[105px]"
          />
        </div>
      </div>

      <div className="p-3 space-y-2.5">
        {isLoading ? (
          <div className="py-6 text-center text-xs font-bold text-slate-500">
            Loading work log...
          </div>
        ) : (
          <>
            <StepperRow
              label="Delivery"
              labelBn="ডেলিভারি"
              rate={rates.deliveryRate}
              count={deliveryCount}
              setCount={setDeliveryCount}
              icon={Truck}
              accentClass="bg-gradient-to-br from-sky-500 to-blue-600"
            />
            <StepperRow
              label="Refilling"
              labelBn="রিফিলিং"
              rate={rates.refillingRate}
              count={refillingCount}
              setCount={setRefillingCount}
              icon={Droplets}
              accentClass="bg-gradient-to-br from-emerald-500 to-teal-500"
            />
            <StepperRow
              label="Transporting"
              labelBn="মাল পরিবহন"
              rate={rates.transportRate}
              count={transportCount}
              setCount={setTransportCount}
              icon={Package}
              accentClass="bg-gradient-to-br from-amber-500 to-orange-500"
            />

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (ঐচ্ছিক মন্তব্য)..."
              className="w-full h-10 rounded-xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-white"
            />

            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                Estimated Pay ({workDate})
              </span>
              <span className="text-base font-black text-emerald-700 dark:text-emerald-300">
                {formatCurrency(totalEarned)}
              </span>
            </div>

            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-black text-sm shadow-sm gap-1.5 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              Save Work Log (জমা দিন)
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
