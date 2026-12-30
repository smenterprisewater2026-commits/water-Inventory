"use client";

import * as React from "react";
import { Truck, Package, Droplets, Plus, Minus, Save, Calendar, Building2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useSubmitLoadingSync } from "@/components/providers/SubmitOverlayProvider";
import {
  getMyWorkLogForDate,
  upsertStaffWorkLog,
} from "@/modules/worklogs/worklog.service";
import { getRefillVendors } from "@/modules/jars/jar.service";
import { getISTDateString } from "@/lib/ist";

export function StaffDailyWorkLogCard({ refreshKey = 0 }: { refreshKey?: number }) {
  const { addToast } = useToast();
  const todayStr = React.useMemo(() => getISTDateString(), []);
  const [workDate, setWorkDate] = React.useState(todayStr);
  const [jarDeliveryCount, setJarDeliveryCount] = React.useState(0);
  const [pettyDeliveryCount, setPettyDeliveryCount] = React.useState(0);
  const [refillingCount, setRefillingCount] = React.useState(0);
  const [initialRefillingCount, setInitialRefillingCount] = React.useState(0);
  const [notes, setNotes] = React.useState("");
  const [vendors, setVendors] = React.useState<Array<{ id: string; name: string }>>([]);
  const [selectedSupplierId, setSelectedSupplierId] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);

  useSubmitLoadingSync(isSaving, "Saving Today's Work...", "কাজের হিসাব সংরক্ষণ হচ্ছে...");

  React.useEffect(() => {
    let active = true;
    getRefillVendors()
      .then((res) => {
        if (active && res.success && res.data) setVendors(res.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadLog = React.useCallback(async (dateStr: string) => {
    setIsLoading(true);
    try {
      const res = await getMyWorkLogForDate(dateStr);
      if (res.success && res.data) {
        const refCount = res.data.log?.refilling_count ?? 0;
        setJarDeliveryCount(res.data.log?.delivery_count ?? 0);
        setPettyDeliveryCount(res.data.log?.petty_delivery_count ?? 0);
        setRefillingCount(refCount);
        setInitialRefillingCount(refCount);
        setNotes(res.data.log?.notes ?? "");
        setSelectedSupplierId("");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadLog(workDate);
  }, [workDate, refreshKey, loadLog]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await upsertStaffWorkLog({
        workDate,
        jarDeliveryCount,
        pettyDeliveryCount,
        refillingCount,
        supplierId: selectedSupplierId || undefined,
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

      const refillDelta = Math.max(0, refillingCount - initialRefillingCount);
      const vendorName = vendors.find((v) => v.id === selectedSupplierId)?.name;
      const vendorMsg =
        selectedSupplierId && refillDelta > 0 && vendorName
          ? ` +${refillDelta} added to ${vendorName} khata.`
          : "";

      setInitialRefillingCount(refillingCount);
      setSelectedSupplierId("");

      addToast({
        type: "success",
        title: "Work Log Saved",
        message: `Saved ${jarDeliveryCount} jar delivery, ${pettyDeliveryCount} petty delivery, ${refillingCount} refilling for ${workDate}.${vendorMsg}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const StepperRow = ({
    label,
    labelBn,
    count,
    setCount,
    icon: Icon,
    accentClass,
  }: {
    label: string;
    labelBn: string;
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
            {labelBn}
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
            Jar delivery, petty delivery &amp; refilling counts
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
              label="Jar Delivery"
              labelBn="জার ডেলিভারি"
              count={jarDeliveryCount}
              setCount={setJarDeliveryCount}
              icon={Truck}
              accentClass="bg-gradient-to-br from-sky-500 to-blue-600"
            />
            <StepperRow
              label="Petty Delivery"
              labelBn="পেটি ডেলিভারি"
              count={pettyDeliveryCount}
              setCount={setPettyDeliveryCount}
              icon={Package}
              accentClass="bg-gradient-to-br from-amber-500 to-orange-500"
            />
            <StepperRow
              label="Refilling"
              labelBn="রিফিলিং"
              count={refillingCount}
              setCount={setRefillingCount}
              icon={Droplets}
              accentClass="bg-gradient-to-br from-emerald-500 to-teal-500"
            />

            {/* Vendor selection for refilling */}
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 space-y-1">
              <label className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                <Building2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Refill Vendor / Plant (ভেন্ডর বেছে নিন)</span>
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">— Select Vendor (Optional) —</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
              {selectedSupplierId && refillingCount > initialRefillingCount && (
                <p className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                  +{refillingCount - initialRefillingCount} jar fill-up will be added to{" "}
                  {vendors.find((v) => v.id === selectedSupplierId)?.name || "vendor"}&apos;s khata.
                </p>
              )}
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (ঐচ্ছিক মন্তব্য)..."
              className="w-full h-10 rounded-xl border border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-white"
            />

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
