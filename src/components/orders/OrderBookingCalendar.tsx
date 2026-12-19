"use client";

import * as React from "react";
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Plus,
  Truck,
  CheckCircle2,
  Clock,
  Droplets,
  UserCheck,
  Ban,
  Phone,
  MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OrderRecord } from "@/modules/orders/order.schema";
import { formatCurrency } from "@/lib/utils";

interface OrderBookingCalendarProps {
  orders: OrderRecord[];
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  onBookForDate: (dateStr: string) => void;
  onDeliverOrder: (order: OrderRecord) => void;
  onAssignOrder: (order: OrderRecord) => void;
  onCancelOrder: (order: OrderRecord) => void;
}

interface DaySummary {
  total: number;
  pending: number;
  delivered: number;
  cancelled: number;
  jars: number;
  revenue: number;
  orders: OrderRecord[];
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

export function OrderBookingCalendar({
  orders,
  selectedDate,
  onSelectDate,
  onBookForDate,
  onDeliverOrder,
  onAssignOrder,
  onCancelOrder,
}: OrderBookingCalendarProps) {
  const todayStr = React.useMemo(() => new Date().toISOString().split("T")[0], []);

  const [viewMonth, setViewMonth] = React.useState<{ year: number; month: number }>(() => {
    const base = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });

  // Aggregate orders by delivery_date (YYYY-MM-DD)
  const dayMap = React.useMemo(() => {
    const map: Record<string, DaySummary> = {};
    orders.forEach((o) => {
      const d = o.delivery_date || (o.created_at ? o.created_at.split("T")[0] : "");
      if (!d) return;
      if (!map[d]) {
        map[d] = {
          total: 0,
          pending: 0,
          delivered: 0,
          cancelled: 0,
          jars: 0,
          revenue: 0,
          orders: [],
        };
      }
      const entry = map[d];
      entry.orders.push(o);
      entry.total += 1;
      if (o.status === "DELIVERED") {
        entry.delivered += 1;
        entry.revenue += Number(o.total_amount || 0);
      } else if (o.status === "CANCELLED") {
        entry.cancelled += 1;
      } else {
        entry.pending += 1;
        entry.revenue += Number(o.total_amount || 0);
      }
      if (o.status !== "CANCELLED" && o.items) {
        o.items.forEach((it) => {
          entry.jars += Number(it.quantity || 0);
        });
      }
    });
    return map;
  }, [orders]);

  const monthLabel = React.useMemo(() => {
    return new Date(viewMonth.year, viewMonth.month, 1).toLocaleDateString("en-IN", {
      month: "long",
      year: "numeric",
    });
  }, [viewMonth]);

  const calendarCells = React.useMemo(() => {
    const firstDayOfMonth = new Date(viewMonth.year, viewMonth.month, 1).getDay();
    const daysInMonth = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null }> = [];

    for (let i = 0; i < firstDayOfMonth; i++) {
      cells.push({ day: null, dateStr: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, dateStr: toIsoDate(viewMonth.year, viewMonth.month, day) });
    }
    return cells;
  }, [viewMonth]);

  const goToPrevMonth = () => {
    setViewMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goToNextMonth = () => {
    setViewMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const goToToday = () => {
    const now = new Date();
    setViewMonth({ year: now.getFullYear(), month: now.getMonth() });
    onSelectDate(todayStr);
  };

  const selectedDaySummary = dayMap[selectedDate] || {
    total: 0,
    pending: 0,
    delivered: 0,
    cancelled: 0,
    jars: 0,
    revenue: 0,
    orders: [],
  };

  const formattedSelectedDate = React.useMemo(() => {
    if (!selectedDate) return "";
    const d = new Date(`${selectedDate}T00:00:00`);
    return d.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }, [selectedDate]);

  const isSelectedFuture = selectedDate > todayStr;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* LEFT: Colorful Monthly Calendar Grid */}
      <div className="xl:col-span-7 rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
        {/* Calendar Header */}
        <div className="bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center">
              <CalendarDays className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight">{monthLabel}</h2>
              <p className="text-[11px] text-sky-100">
                Tap any date to view bookings or schedule future deliveries
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goToPrevMonth}
              aria-label="Previous month"
              className="h-8 w-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goToToday}
              className="px-3 h-8 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-bold transition-colors cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goToNextMonth}
              aria-label="Next month"
              className="h-8 w-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Color Legend */}
        <div className="px-4 py-2.5 bg-muted/40 border-b border-border flex flex-wrap items-center gap-3 text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Pending / Booked
          </span>
          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Delivered
          </span>
          <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
            Future Booking
          </span>
          <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300">
            <span className="h-2.5 w-2.5 rounded-full ring-2 ring-sky-500 bg-sky-500/20" />
            Selected
          </span>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b border-border bg-muted/20">
          {WEEKDAYS.map((dayName, i) => (
            <div
              key={dayName}
              className={`py-2 text-center text-[11px] font-extrabold uppercase tracking-wider ${
                i === 0 ? "text-rose-500" : "text-muted-foreground"
              }`}
            >
              {dayName}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7 gap-1.5 p-2.5 sm:p-3">
          {calendarCells.map((cell, idx) => {
            if (!cell.day || !cell.dateStr) {
              return <div key={`empty-${idx}`} className="min-h-[68px] sm:min-h-[82px] rounded-xl bg-muted/15" />;
            }

            const dateStr = cell.dateStr;
            const summary = dayMap[dateStr];
            const isToday = dateStr === todayStr;
            const isSelected = dateStr === selectedDate;
            const isFuture = dateStr > todayStr;
            const activeCount = summary ? summary.pending + summary.delivered : 0;

            // Color styling based on status
            let cellStyle =
              "bg-background hover:bg-muted/60 border-border/70 text-foreground";
            if (summary && summary.pending > 0 && isFuture) {
              cellStyle =
                "bg-indigo-50/90 dark:bg-indigo-950/35 hover:bg-indigo-100/80 border-indigo-300 dark:border-indigo-700/70";
            } else if (summary && summary.pending > 0) {
              cellStyle =
                "bg-amber-50/90 dark:bg-amber-950/35 hover:bg-amber-100/80 border-amber-300 dark:border-amber-700/70";
            } else if (summary && summary.delivered > 0) {
              cellStyle =
                "bg-emerald-50/90 dark:bg-emerald-950/30 hover:bg-emerald-100/80 border-emerald-300 dark:border-emerald-700/70";
            }

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => onSelectDate(dateStr)}
                className={`min-h-[68px] sm:min-h-[82px] rounded-xl border p-1.5 sm:p-2 flex flex-col justify-between text-left transition-all cursor-pointer relative ${cellStyle} ${
                  isSelected
                    ? "ring-2 ring-sky-500 border-sky-500 shadow-md shadow-sky-500/15 scale-[1.02] z-10"
                    : ""
                } ${isToday && !isSelected ? "border-sky-400 dark:border-sky-500" : ""}`}
              >
                <div className="flex items-center justify-between w-full gap-1">
                  <span
                    className={`text-xs sm:text-sm font-black leading-none ${
                      isToday
                        ? "px-1.5 py-0.5 rounded-md bg-sky-600 text-white"
                        : isSelected
                        ? "text-sky-600 dark:text-sky-400"
                        : "text-foreground"
                    }`}
                  >
                    {cell.day}
                  </span>

                  {activeCount > 0 && (
                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded-full bg-slate-900/10 dark:bg-white/15 text-foreground">
                      {activeCount}
                    </span>
                  )}
                </div>

                {summary && activeCount > 0 ? (
                  <div className="space-y-1 mt-1 w-full">
                    <div className="flex items-center gap-1 flex-wrap">
                      {summary.pending > 0 && (
                        <span
                          className={`inline-flex items-center gap-0.5 text-[9px] sm:text-[10px] font-extrabold px-1.5 py-0.2 rounded-md ${
                            isFuture
                              ? "bg-indigo-600 text-white"
                              : "bg-amber-500 text-white"
                          }`}
                        >
                          {summary.pending} {isFuture ? "Bkd" : "Pend"}
                        </span>
                      )}
                      {summary.delivered > 0 && (
                        <span className="inline-flex items-center gap-0.5 text-[9px] sm:text-[10px] font-extrabold px-1.5 py-0.2 rounded-md bg-emerald-600 text-white">
                          ✓{summary.delivered}
                        </span>
                      )}
                    </div>
                    {summary.jars > 0 && (
                      <div className="text-[9px] sm:text-[10px] font-bold text-muted-foreground truncate">
                        💧 {summary.jars} units
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[9px] text-muted-foreground/50 font-medium mt-auto">
                    —
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT: Selected Date Bookings & Direct Deliver Actions */}
      <div className="xl:col-span-5 rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex flex-col">
        {/* Selected Date Header */}
        <div
          className={`p-4 border-b border-border flex flex-wrap items-center justify-between gap-3 ${
            isSelectedFuture
              ? "bg-gradient-to-r from-indigo-500/15 via-sky-500/10 to-purple-500/10"
              : "bg-gradient-to-r from-sky-500/15 via-cyan-500/10 to-emerald-500/10"
          }`}
        >
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-foreground">
                {formattedSelectedDate}
              </h3>
              {selectedDate === todayStr && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-600 text-white">
                  TODAY
                </span>
              )}
              {isSelectedFuture && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-600 text-white">
                  ADVANCE BOOKING
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {selectedDaySummary.total} orders • {selectedDaySummary.jars} units •{" "}
              <span className="font-bold text-foreground">
                {formatCurrency(selectedDaySummary.revenue)}
              </span>
            </p>
          </div>

          <Button
            size="sm"
            onClick={() => onBookForDate(selectedDate)}
            className="gap-1.5 bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-bold text-xs shadow-sm cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Book for This Date
          </Button>
        </div>

        {/* Orders List for Selected Date */}
        <div className="p-3.5 sm:p-4 space-y-3 max-h-[540px] overflow-y-auto">
          {selectedDaySummary.orders.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl border border-dashed border-border bg-muted/20 space-y-3">
              <div className="mx-auto h-11 w-11 rounded-2xl bg-sky-500/10 text-sky-600 flex items-center justify-center">
                <CalendarDays className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-foreground">
                  No bookings for {formattedSelectedDate}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  You can schedule an advance delivery order for this date even if stock is currently 0.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onBookForDate(selectedDate)}
                className="gap-1.5 text-xs font-bold border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
              >
                <Plus className="h-3.5 w-3.5" />
                + Add Booking for {selectedDate}
              </Button>
            </div>
          ) : (
            selectedDaySummary.orders.map((order) => {
              const isDelivered = order.status === "DELIVERED";
              const isCancelled = order.status === "CANCELLED";
              const canAct = !isDelivered && !isCancelled;

              return (
                <div
                  key={order.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                    isDelivered
                      ? "border-emerald-500/35 bg-emerald-500/5"
                      : isCancelled
                      ? "border-rose-500/25 bg-rose-500/5 opacity-75"
                      : isSelectedFuture
                      ? "border-indigo-500/35 bg-indigo-500/5"
                      : "border-amber-500/40 bg-amber-500/5"
                  }`}
                >
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-muted-foreground">
                          #{order.order_number}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                            isDelivered
                              ? "bg-emerald-600 text-white"
                              : isCancelled
                              ? "bg-rose-600 text-white"
                              : order.status === "ASSIGNED" || order.status === "OUT_FOR_DELIVERY"
                              ? "bg-sky-600 text-white"
                              : "bg-amber-500 text-white"
                          }`}
                        >
                          {isDelivered ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {order.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <h4 className="font-black text-sm text-foreground mt-1 truncate">
                        {order.customer_name}
                      </h4>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-black text-sm text-foreground">
                        {formatCurrency(order.total_amount)}
                      </div>
                      <div
                        className={`text-[10px] font-bold ${
                          order.payment_status === "PAID"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {order.payment_status === "PAID" ? "PAID" : "UNPAID / DUE"}
                      </div>
                    </div>
                  </div>

                  {/* Details */}
                  <div className="text-[11px] text-muted-foreground space-y-1">
                    {order.customer_phone && (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3 w-3 text-sky-500 shrink-0" />
                        <span>{order.customer_phone}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3 w-3 text-rose-500 shrink-0" />
                      <span className="truncate">{order.delivery_address}</span>
                    </div>
                    {order.items && order.items.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        <Droplets className="h-3 w-3 text-cyan-500 shrink-0" />
                        {order.items.map((it, idx) => (
                          <span
                            key={`${it.product_id}-${idx}`}
                            className="px-1.5 py-0.5 rounded bg-background border border-border text-[10px] font-bold text-foreground"
                          >
                            {it.quantity}× {it.product_name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Direct Actions */}
                  {canAct && (
                    <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2 flex-wrap">
                      <Button
                        size="sm"
                        onClick={() => onDeliverOrder(order)}
                        className="h-8 text-xs font-bold bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white gap-1.5 shadow-xs cursor-pointer"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Deliver Now
                      </Button>

                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onAssignOrder(order)}
                          className="h-8 text-xs font-semibold gap-1 cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-sky-500" />
                          {order.assigned_staff_name ? order.assigned_staff_name : "Assign"}
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onCancelOrder(order)}
                          className="h-8 text-xs font-semibold text-rose-600 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/30 gap-1 cursor-pointer"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
