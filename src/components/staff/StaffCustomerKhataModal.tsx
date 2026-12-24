"use client";

import * as React from "react";
import {
  BookOpen,
  Phone,
  MapPin,
  Droplets,
  Calendar,
  X,
  Receipt,
  CheckCircle2,
  Clock,
  ArrowDownLeft,
} from "lucide-react";
import {
  getStaffCustomerKhata,
  StaffCustomerKhataData,
} from "@/modules/staff/staff-portal.service";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scroll-lock";
import { formatCurrency } from "@/lib/utils";

interface StaffCustomerKhataModalProps {
  customerId: string | null;
  onClose: () => void;
}

function formatPrettyDate(isoDate: string): string {
  const parts = (isoDate || "").split("-");
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function StaffCustomerKhataModal({
  customerId,
  onClose,
}: StaffCustomerKhataModalProps) {
  const [data, setData] = React.useState<StaffCustomerKhataData | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<"ORDERS" | "PAYMENTS">("ORDERS");

  React.useEffect(() => {
    if (!customerId) return;
    setTab("ORDERS");
    setLoading(true);
    setError(null);
    lockBodyScroll();

    getStaffCustomerKhata(customerId)
      .then((res) => {
        if (res.success && res.data) {
          setData(res.data);
        } else {
          setError(res.error || "Could not load customer khata.");
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Could not load customer khata.");
      })
      .finally(() => setLoading(false));

    return () => unlockBodyScroll();
  }, [customerId]);

  if (!customerId) return null;

  const customer = data?.customer;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] rounded-t-3xl sm:rounded-3xl bg-slate-50 dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — Read-Only Khata */}
        <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 p-4 text-white shrink-0">
          <div className="w-10 h-1 bg-white/40 rounded-full mx-auto mb-2 sm:hidden" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-black mb-1">
                <BookOpen className="h-3 w-3" />
                <span>Customer Khata (শুধু দেখার জন্য • View Only)</span>
              </div>
              <h2 className="text-lg font-black leading-tight truncate">
                {customer?.business_name || customer?.contact_name || "Loading..."}
              </h2>
              {customer && (
                <div className="flex items-center gap-2.5 text-[11px] font-semibold text-sky-100 mt-0.5 flex-wrap">
                  {customer.phone && (
                    <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1 hover:underline">
                      <Phone className="h-3 w-3" />
                      {customer.phone}
                    </a>
                  )}
                  {customer.address && (
                    <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{customer.address}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
              aria-label="Close khata"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {loading ? (
            <div className="py-12 text-center text-xs font-bold text-slate-500">
              Loading customer history...
            </div>
          ) : error ? (
            <div className="py-10 text-center text-xs font-bold text-rose-600">{error}</div>
          ) : data && customer ? (
            <>
              {/* 2-Column Summary Strip */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-sky-200 dark:border-sky-800/60 bg-white dark:bg-[#1a2335] p-3 text-center shadow-xs">
                  <span className="text-[10px] font-black uppercase text-sky-700 dark:text-sky-300 flex items-center justify-center gap-1">
                    <Droplets className="h-3 w-3" /> Jars at House
                  </span>
                  <div className="text-xl font-black text-sky-700 dark:text-sky-300 mt-0.5 tabular-nums">
                    {customer.total_jars_holding}
                  </div>
                </div>

                <div
                  className={`rounded-2xl border p-3 text-center shadow-xs ${
                    customer.current_balance > 0
                      ? "border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-700/60"
                      : "border-emerald-200 bg-white dark:bg-[#1a2335] dark:border-emerald-800/60"
                  }`}
                >
                  <span
                    className={`text-[10px] font-black uppercase block ${
                      customer.current_balance > 0
                        ? "text-rose-700 dark:text-rose-300"
                        : "text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    Pending Due (বাকি)
                  </span>
                  <div
                    className={`text-xl font-black mt-0.5 tabular-nums ${
                      customer.current_balance > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {formatCurrency(customer.current_balance)}
                  </div>
                </div>
              </div>

              {/* Tabs: Orders vs Payments */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80">
                <button
                  type="button"
                  onClick={() => setTab("ORDERS")}
                  className={`py-2 px-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    tab === "ORDERS"
                      ? "bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Orders ({data.orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("PAYMENTS")}
                  className={`py-2 px-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                    tab === "PAYMENTS"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  Payments ({data.payments.length})
                </button>
              </div>

              {tab === "ORDERS" ? (
                data.orders.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 bg-white dark:bg-[#1a2335] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                    <Receipt className="h-7 w-7 mx-auto mb-1.5 text-slate-400" />
                    No orders yet for this customer.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {data.orders.map((ord) => {
                      const isDone = ord.status === "DELIVERED";
                      const isPaid = ord.payment_status === "PAID";
                      return (
                        <div
                          key={ord.id}
                          className={`rounded-2xl border border-l-4 ${
                            isPaid ? "border-l-emerald-500" : "border-l-rose-500"
                          } border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#1a2335] p-3 shadow-xs space-y-2`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-black text-slate-700 dark:text-slate-200">
                                  <Calendar className="h-3 w-3" />
                                  {formatPrettyDate(ord.delivery_date)}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-black ${
                                    isDone
                                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
                                      : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                                  }`}
                                >
                                  {isDone ? <CheckCircle2 className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
                                  {isDone ? "Delivered" : ord.status.replace(/_/g, " ")}
                                </span>
                                {isDone && ord.delivered_at && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold bg-emerald-600 text-white">
                                    <Clock className="h-2.5 w-2.5" />
                                    {new Date(ord.delivered_at).toLocaleTimeString("en-IN", {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                      hour12: true,
                                    })}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500">
                                #{ord.order_number.slice(-6)}
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <div className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                                {formatCurrency(ord.total_amount)}
                              </div>
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-black mt-0.5 ${
                                  isPaid
                                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                                    : "bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300"
                                }`}
                              >
                                {isPaid ? "Paid" : "Due (বাকি)"}
                              </span>
                            </div>
                          </div>

                          {ord.items.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {ord.items.map((it, idx) => (
                                <span
                                  key={idx}
                                  className="px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 text-[10px] font-bold text-sky-900 dark:text-sky-200"
                                >
                                  {it.quantity} × {it.product_name}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : data.payments.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 bg-white dark:bg-[#1a2335] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700">
                  No payments recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {data.payments.map((pay) => (
                    <div
                      key={pay.id}
                      className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 border-l-4 border-l-emerald-500 bg-white dark:bg-[#1a2335] p-3 shadow-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 text-[10px] font-black">
                            <ArrowDownLeft className="h-3 w-3" />
                            {pay.payment_method}
                          </span>
                          <span className="text-xs font-black text-slate-900 dark:text-white">
                            {formatPrettyDate(pay.payment_date)}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {pay.payment_number}
                        </div>
                        {pay.notes && (
                          <p className="text-[11px] text-slate-500 italic truncate">{pay.notes}</p>
                        )}
                      </div>

                      <div className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        {formatCurrency(pay.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
