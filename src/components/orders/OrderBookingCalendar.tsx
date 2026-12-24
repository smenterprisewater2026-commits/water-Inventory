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
  Pencil,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { OrderRecord } from "@/modules/orders/order.schema";
import { formatCurrency } from "@/lib/utils";
import { parseWalkInOrder } from "@/lib/walkin";
import { formatISTTime } from "@/lib/ist";
import { ReturnOrderItemsModal } from "@/components/orders/ReturnOrderItemsModal";

interface OrderBookingCalendarProps {
  orders: OrderRecord[];
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  onBookForDate: (dateStr: string) => void;
  onDeliverOrder: (order: OrderRecord) => void;
  onAssignOrder: (order: OrderRecord) => void;
  onCancelOrder: (order: OrderRecord) => void;
  onEditOrder?: (order: OrderRecord) => void;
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

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAYS_FULL = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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
  onEditOrder,
}: OrderBookingCalendarProps) {
  const todayStr = React.useMemo(() => new Date().toISOString().split("T")[0], []);
  const dayPanelRef = React.useRef<HTMLDivElement | null>(null);

  const [viewMonth, setViewMonth] = React.useState<{ year: number; month: number }>(() => {
    const base = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();
    return { year: base.getFullYear(), month: base.getMonth() };
  });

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
    for (let i = 0; i < firstDayOfMonth; i++) cells.push({ day: null, dateStr: null });
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push({ day, dateStr: toIsoDate(viewMonth.year, viewMonth.month, day) });
    }
    return cells;
  }, [viewMonth]);

  const [orderToReturn, setOrderToReturn] = React.useState<OrderRecord | null>(null);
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

  const handleDateTap = (dateStr: string) => {
    onSelectDate(dateStr);
    // Gently scroll selected day panel into view only if it's below the fold on mobile
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      dayPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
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
    });
  }, [selectedDate]);

  const isSelectedFuture = selectedDate > todayStr;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-5 items-start">
      {/* LEFT: Ultra-compact Monthly Calendar on Mobile, Spacious on Desktop */}
      <div className="xl:col-span-7 rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
        {/* Compact Calendar Header */}
        <div className="bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 text-white px-3 py-2.5 sm:px-4 sm:py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5 text-sky-100 shrink-0" />
            <h2 className="text-sm sm:text-lg font-black tracking-tight truncate">
              {monthLabel}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={goToPrevMonth}
              aria-label="Previous month"
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goToToday}
              className="px-2.5 h-7 sm:h-8 rounded-lg bg-white/20 hover:bg-white/30 text-[11px] sm:text-xs font-bold cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={goToNextMonth}
              aria-label="Next month"
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Slim Color Legend */}
        <div className="px-2.5 py-1.5 sm:px-4 sm:py-2 bg-muted/40 border-b border-border flex items-center justify-between sm:justify-start gap-2 sm:gap-4 text-[10px] sm:text-[11px] font-bold">
          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Pending
          </span>
          <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300">
            <span className="h-2 w-2 rounded-full bg-indigo-500" />
            Booked
          </span>
          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Delivered
          </span>
          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
            <span className="h-2 w-2 rounded-full ring-2 ring-sky-500 bg-sky-500/20" />
            Selected
          </span>
        </div>

        {/* Weekday Headers */}
        <div className="grid grid-cols-7 border-b border-border bg-muted/20">
          {WEEKDAYS.map((shortDay, i) => (
            <div
              key={`${shortDay}-${i}`}
              className={`py-1.5 text-center text-[10px] sm:text-[11px] font-extrabold uppercase ${
                i === 0 ? "text-rose-500" : "text-muted-foreground"
              }`}
            >
              <span className="sm:hidden">{shortDay}</span>
              <span className="hidden sm:inline">{WEEKDAYS_FULL[i]}</span>
            </div>
          ))}
        </div>

        {/* Compact Days Grid (entire month fits cleanly on mobile!) */}
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 p-1.5 sm:p-2.5">
          {calendarCells.map((cell, idx) => {
            if (!cell.day || !cell.dateStr) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="h-11 sm:min-h-[72px] rounded-lg sm:rounded-xl bg-muted/15"
                />
              );
            }

            const dateStr = cell.dateStr;
            const summary = dayMap[dateStr];
            const isToday = dateStr === todayStr;
            const isSelected = dateStr === selectedDate;
            const isFuture = dateStr > todayStr;
            const activeCount = summary ? summary.pending + summary.delivered : 0;

            let cellStyle =
              "bg-background hover:bg-muted/60 border-border/60 text-foreground";
            if (summary && summary.pending > 0 && isFuture) {
              cellStyle =
                "bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-400/70 text-indigo-950 dark:text-indigo-100";
            } else if (summary && summary.pending > 0) {
              cellStyle =
                "bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/70 text-amber-950 dark:text-amber-100";
            } else if (summary && summary.delivered > 0) {
              cellStyle =
                "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/70 text-emerald-950 dark:text-emerald-100";
            }

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => handleDateTap(dateStr)}
                className={`h-11 sm:min-h-[72px] rounded-lg sm:rounded-xl border p-1 sm:p-1.5 flex flex-col items-center sm:items-stretch justify-between transition-all cursor-pointer relative ${cellStyle} ${
                  isSelected
                    ? "ring-2 ring-sky-500 border-sky-500 shadow-sm z-10"
                    : ""
                } ${isToday && !isSelected ? "border-sky-500 border-2" : ""}`}
              >
                <div className="flex items-center justify-center sm:justify-between w-full">
                  <span
                    className={`text-[11px] sm:text-xs font-black leading-none ${
                      isToday
                        ? "px-1 py-0.5 rounded bg-sky-600 text-white"
                        : isSelected
                        ? "text-sky-600 dark:text-sky-400"
                        : ""
                    }`}
                  >
                    {cell.day}
                  </span>

                  {activeCount > 0 && (
                    <span className="hidden sm:inline text-[10px] font-black px-1.5 py-0.2 rounded-full bg-slate-900/10 dark:bg-white/15">
                      {activeCount}
                    </span>
                  )}
                </div>

                {/* Mobile: sleek status dots + tiny count */}
                {summary && activeCount > 0 ? (
                  <>
                    <div className="flex sm:hidden items-center justify-center gap-0.5">
                      {summary.pending > 0 && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isFuture ? "bg-indigo-600" : "bg-amber-500"
                          }`}
                        />
                      )}
                      {summary.delivered > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                      )}
                      <span className="text-[9px] font-black leading-none ml-0.5">
                        {activeCount}
                      </span>
                    </div>

                    {/* Desktop: full pills + unit count */}
                    <div className="hidden sm:flex flex-col gap-0.5 w-full mt-auto">
                      <div className="flex items-center gap-1 flex-wrap">
                        {summary.pending > 0 && (
                          <span
                            className={`text-[9px] font-extrabold px-1 py-0.2 rounded text-white ${
                              isFuture ? "bg-indigo-600" : "bg-amber-500"
                            }`}
                          >
                            {summary.pending} {isFuture ? "Bkd" : "Pend"}
                          </span>
                        )}
                        {summary.delivered > 0 && (
                          <span className="text-[9px] font-extrabold px-1 py-0.2 rounded bg-emerald-600 text-white">
                            ✓{summary.delivered}
                          </span>
                        )}
                      </div>
                      {summary.jars > 0 && (
                        <div className="text-[9px] font-bold text-muted-foreground truncate">
                          💧 {summary.jars}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <span className="hidden sm:block text-[9px] text-muted-foreground/40 mt-auto">
                    —
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* RIGHT / BELOW ON MOBILE: Selected Date Bookings & Direct Deliver Actions */}
      <div
        ref={dayPanelRef}
        className="xl:col-span-5 rounded-2xl border border-border bg-card shadow-sm overflow-hidden flex flex-col"
      >
        {/* Compact Selected Date Header */}
        <div
          className={`px-3 py-2.5 sm:p-4 border-b border-border flex items-center justify-between gap-2 ${
            isSelectedFuture
              ? "bg-gradient-to-r from-indigo-500/15 via-sky-500/10 to-purple-500/10"
              : "bg-gradient-to-r from-sky-500/15 via-cyan-500/10 to-emerald-500/10"
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-foreground">
                {formattedSelectedDate}
              </h3>
              {selectedDate === todayStr && (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-sky-600 text-white">
                  TODAY
                </span>
              )}
              {isSelectedFuture && (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-indigo-600 text-white">
                  BOOKED
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {selectedDaySummary.total} orders • {selectedDaySummary.jars} units •{" "}
              <span className="font-bold text-foreground">
                {formatCurrency(selectedDaySummary.revenue)}
              </span>
            </p>
          </div>

          <Button
            size="sm"
            onClick={() => onBookForDate(selectedDate)}
            className="gap-1 h-8 px-2.5 sm:px-3 bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-bold text-xs shadow-xs shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Book</span>
          </Button>
        </div>

        {/* Orders List for Selected Date */}
        <div className="p-2.5 sm:p-3.5 space-y-2.5 max-h-[520px] overflow-y-auto">
          {selectedDaySummary.orders.length === 0 ? (
            <div className="py-6 px-3 text-center rounded-xl border border-dashed border-border bg-muted/20 space-y-2">
              <p className="text-xs font-bold text-foreground">
                No orders for {formattedSelectedDate}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onBookForDate(selectedDate)}
                className="gap-1 h-8 text-xs font-bold border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Book Order for {formattedSelectedDate}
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
                  className={`rounded-xl border-2 border-l-4 p-3 space-y-2 shadow-sm transition-all ${
                    isDelivered
                      ? "border-emerald-300 dark:border-emerald-700 border-l-emerald-600 bg-gradient-to-br from-emerald-100/90 via-teal-50/90 to-emerald-50 dark:from-emerald-950/60 dark:via-teal-950/40 dark:to-slate-900"
                      : isCancelled
                      ? "border-rose-300 dark:border-rose-800 border-l-rose-600 bg-gradient-to-br from-rose-100/80 via-pink-50/80 to-rose-50 dark:from-rose-950/50 dark:via-pink-950/30 dark:to-slate-900 opacity-85"
                      : isSelectedFuture
                      ? "border-indigo-300 dark:border-indigo-700 border-l-indigo-600 bg-gradient-to-br from-indigo-100/90 via-violet-50/90 to-sky-50 dark:from-indigo-950/60 dark:via-violet-950/40 dark:to-slate-900"
                      : order.status === "ASSIGNED" || order.status === "OUT_FOR_DELIVERY"
                      ? "border-sky-300 dark:border-sky-700 border-l-sky-600 bg-gradient-to-br from-sky-100/90 via-cyan-50/90 to-blue-50 dark:from-sky-950/60 dark:via-cyan-950/40 dark:to-slate-900"
                      : "border-amber-300 dark:border-amber-700 border-l-amber-500 bg-gradient-to-br from-amber-100/95 via-yellow-50/90 to-orange-50 dark:from-amber-950/60 dark:via-orange-950/40 dark:to-slate-900"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black ${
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
                            <CheckCircle2 className="h-2.5 w-2.5" />
                          ) : (
                            <Clock className="h-2.5 w-2.5" />
                          )}
                          {order.status.replace(/_/g, " ")}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          #{order.order_number.slice(-6)}
                        </span>
                        {parseWalkInOrder(order.notes).isOneTime && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-500 text-white">
                            One-Time
                          </span>
                        )}
                        {isDelivered && (order.delivered_at || order.updated_at) && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-600 text-white">
                            <Clock className="h-2.5 w-2.5" />
                            {formatISTTime(order.delivered_at || order.updated_at)}
                          </span>
                        )}
                      </div>
                      <h4 className="font-black text-sm text-foreground mt-0.5 truncate">
                        {parseWalkInOrder(order.notes).guestName || order.customer_name}
                      </h4>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-black text-sm text-foreground">
                        {formatCurrency(order.total_amount)}
                      </div>
                      <div
                        className={`text-[9px] font-bold ${
                          order.payment_status === "PAID"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                        }`}
                      >
                        {order.payment_status === "PAID" ? "PAID" : "DUE"}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-muted-foreground space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {(parseWalkInOrder(order.notes).guestPhone || (order.customer_phone && order.customer_phone !== "0000000000")) && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3 text-sky-500" />
                          {parseWalkInOrder(order.notes).guestPhone || order.customer_phone}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 truncate max-w-full">
                        <MapPin className="h-3 w-3 text-rose-500 shrink-0" />
                        <span className="truncate">{order.delivery_address}</span>
                      </span>
                    </div>

                    {order.items && order.items.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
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

                  {order.status !== "CANCELLED" && (
                    <div className="pt-2 border-t border-border/60 flex items-center gap-1.5">
                      {canAct ? (
                        <Button
                          size="sm"
                          onClick={() => onDeliverOrder(order)}
                          className="flex-1 h-8 text-xs font-bold bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white gap-1 cursor-pointer"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Deliver
                        </Button>
                      ) : (
                        <div className="flex-1 text-[11px] font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1 px-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Delivered
                        </div>
                      )}

                      {isDelivered && (
                        <Button
                          size="sm"
                          onClick={() => setOrderToReturn(order)}
                          className="h-8 px-2.5 text-xs font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white gap-1 cursor-pointer"
                          aria-label="Return items"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Return
                        </Button>
                      )}

                      {onEditOrder && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onEditOrder(order)}
                          className="h-8 px-2.5 text-xs font-bold text-sky-700 dark:text-sky-300 border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-800 hover:bg-sky-50 gap-1 cursor-pointer"
                          aria-label="Edit order"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                      )}

                      {canAct && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onAssignOrder(order)}
                          className="h-8 px-2.5 text-xs font-semibold gap-1 cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5 text-sky-500" />
                          <span className="max-w-[72px] truncate">
                            {order.assigned_staff_name || "Assign"}
                          </span>
                        </Button>
                      )}

                      {canAct && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => onCancelOrder(order)}
                          className="h-8 px-2 text-xs font-semibold text-rose-600 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          aria-label="Cancel order"
                        >
                          <Ban className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
      <ReturnOrderItemsModal
        order={orderToReturn}
        isOpen={Boolean(orderToReturn)}
        onClose={() => setOrderToReturn(null)}
        onReturned={() => {
          if (typeof window !== "undefined") {
            window.location.reload();
          }
        }}
      />
    </div>
  );
}
