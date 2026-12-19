"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn, formatErrorMessage } from "@/lib/utils";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "warning" | "info";

export interface ToastMessage {
  id: string;
  type: ToastType;
  title: string;
  description?: string;
  message?: string;
}

interface ToastInput {
  type: ToastType;
  title: string;
  description?: string;
  message?: string;
}

interface ToastContextType {
  toasts: ToastMessage[];
  showToast: (toast: ToastInput) => void;
  addToast: (toast: ToastInput) => void;
  removeToast: (id: string) => void;
}

const ToastContext = React.createContext<ToastContextType | undefined>(undefined);

/**
 * Returns a clear Bengali (বাংলা) explanation alongside English error/warning
 * messages so every user can immediately understand why an action was blocked.
 */
function getBengaliHint(title: string, description?: string): string {
  const combined = `${title} ${description || ""}`.toLowerCase();

  // If the message already contains Bengali script, avoid duplicating it
  if (/[\u0980-\u09FF]/.test(description || "")) {
    return "";
  }

  if (
    combined.includes("insufficient") ||
    combined.includes("warehouse stock") ||
    combined.includes("stock record") ||
    (combined.includes("stock") &&
      (combined.includes("available") ||
        combined.includes("required") ||
        combined.includes("low") ||
        combined.includes("not enough") ||
        combined.includes("deduct")))
  ) {
    return "স্টক কম আছে! গোডাউনে পর্যাপ্ত মাল নেই। আগে স্টক যোগ করুন, তারপর ডেলিভারি বা বিক্রি করুন।";
  }

  if (combined.includes("select who delivered") || combined.includes("delivered by") || combined.includes("staff member")) {
    return "ডেলিভারি স্টাফ নির্বাচন করুন! কে ডেলিভারি করেছে তা সিলেক্ট না করলে অর্ডার সম্পন্ন হবে না।";
  }

  if (combined.includes("select a customer") || combined.includes("customer is required") || combined.includes("customer not found")) {
    return "কাস্টমার নির্বাচন করুন! অর্ডার তৈরি করার আগে একটি কাস্টমার বেছে নিন।";
  }

  if (combined.includes("at least 1 product") || combined.includes("cart cannot be empty") || combined.includes("items array cannot be empty")) {
    return "পণ্য যোগ করুন! অর্ডার বা বিলের জন্য কমপক্ষে ১টি পণ্য নির্বাচন করুন।";
  }

  if (combined.includes("delivery address") || combined.includes("delivery date")) {
    return "ডেলিভারি ঠিকানা ও তারিখ সঠিকভাবে পূরণ করুন।";
  }

  if (combined.includes("cash tendered") || combined.includes("less than total") || combined.includes("less than payable")) {
    return "কাস্টমারের দেওয়া টাকার পরিমাণ মোট বিলের চেয়ে কম। দয়া করে সঠিক টাকা লিখুন।";
  }

  if (combined.includes("unauthorized") || combined.includes("forbidden") || combined.includes("access denied")) {
    return "আপনার এই কাজটি করার অনুমতি নেই। দয়া করে ওনার (Owner) অ্যাকাউন্ট দিয়ে চেষ্টা করুন।";
  }

  if (combined.includes("cannot be deleted") || combined.includes("foreign key") || combined.includes("history")) {
    return "পুরোনো হিসাব বা ডেলিভারি রেকর্ড থাকায় এটি স্থায়ীভাবে ডিলিট করা যাবে না।";
  }

  if (combined.includes("already cancelled") || combined.includes("cannot be cancelled")) {
    return "এই অর্ডারটি ইতিমধ্যে ডেলিভারি বা বাতিল হয়ে গেছে, তাই আবার বাতিল করা যাবে না।";
  }

  if (combined.includes("duplicate") || combined.includes("already exists")) {
    return "এই তথ্যটি আগে থেকেই সিস্টেমে রয়েছে। দয়া করে অন্য নাম বা কোড ব্যবহার করুন।";
  }

  if (combined.includes("pin must be") || combined.includes("invalid pin")) {
    return "সঠিক ৬-সংখ্যার পিন (PIN) নম্বর লিখুন।";
  }

  if (combined.includes("network") || combined.includes("timeout") || combined.includes("fetch")) {
    return "ইন্টারনেট বা সার্ভার সংযোগে সমস্যা হয়েছে। দয়া করে আবার চেষ্টা করুন।";
  }

  if (combined.includes("missing required") || combined.includes("required")) {
    return "প্রয়োজনীয় তথ্য সঠিকভাবে পূরণ করুন, তারপর আবার চেষ্টা করুন।";
  }

  if (combined.includes("negative") || combined.includes("greater than zero") || combined.includes("invalid")) {
    return "প্রদত্ত সংখ্যা বা তথ্যটি সঠিক নয়। দয়া করে যাচাই করে আবার চেষ্টা করুন।";
  }

  return "এই কাজটি সম্পন্ন করা যায়নি। দয়া করে উপরের কারণটি দেখে আবার চেষ্টা করুন।";
}

function getBengaliTitle(type: ToastType, title: string): string {
  if (/[\u0980-\u09FF]/.test(title)) return title;
  if (type === "success") return `${title} (সফল হয়েছে)`;
  if (type === "warning") return `${title} (সতর্কবার্তা)`;
  return `${title} (সমস্যা হয়েছে)`;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastMessage[]>([]);
  const [alertModal, setAlertModal] = React.useState<ToastMessage | null>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!alertModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAlertModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [alertModal]);

  const showToast = React.useCallback(
    ({ type, title, description, message }: ToastInput) => {
      const id = Math.random().toString(36).substring(2, 9);
      const rawDesc = description || message;
      const desc = rawDesc ? formatErrorMessage(rawDesc) : undefined;

      // Show errors, warnings, and success submissions prominently in the center
      // of the screen with English + Bengali messaging until dismissed.
      if (type === "error" || type === "warning" || type === "success") {
        setAlertModal({ id, type, title, description: desc });
        return;
      }

      setToasts((prev) => [...prev, { id, type, title, description: desc }]);

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const addToast = showToast;

  const removeToast = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const bengaliHint =
    alertModal && alertModal.type !== "success"
      ? getBengaliHint(alertModal.title, alertModal.description)
      : "";

  return (
    <ToastContext.Provider value={{ toasts, showToast, addToast, removeToast }}>
      {children}

      {/* Non-blocking corner toasts for success & info */}
      <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-3 sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border bg-card text-card-foreground shadow-lg transition-all animate-in slide-in-from-bottom-5",
              toast.type === "success" && "border-emerald-500/30 bg-emerald-50/95 dark:bg-emerald-950/90",
              toast.type === "info" && "border-primary/30 bg-primary/10 dark:bg-slate-900"
            )}
          >
            {toast.type === "success" && (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            )}
            {toast.type === "info" && (
              <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
            )}

            <div className="flex-1 space-y-0.5">
              <h4 className="text-xs font-semibold text-foreground">{toast.title}</h4>
              {toast.description && (
                <p className="text-xs text-muted-foreground">{toast.description}</p>
              )}
            </div>

            <button
              onClick={() => removeToast(toast.id)}
              className="text-muted-foreground hover:text-foreground p-0.5 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Prominent centered modal for errors & warnings (English + Bengali) */}
      {mounted &&
        alertModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="aquatrack-alert-title"
          >
            <div
              className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150"
              onClick={() => setAlertModal(null)}
            />

            <div
              className={cn(
                "relative z-[201] w-full max-w-md rounded-2xl border-2 bg-card text-card-foreground shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150",
                alertModal.type === "success"
                  ? "border-emerald-500/40"
                  : alertModal.type === "warning"
                  ? "border-amber-500/40"
                  : "border-rose-500/40"
              )}
            >
              {/* Top header */}
              <div
                className={cn(
                  "px-5 py-4 flex items-start gap-3 text-white",
                  alertModal.type === "success"
                    ? "bg-gradient-to-r from-emerald-600 to-teal-500"
                    : alertModal.type === "warning"
                    ? "bg-gradient-to-r from-amber-500 to-orange-500"
                    : "bg-gradient-to-r from-rose-600 to-red-500"
                )}
              >
                <div className="h-10 w-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  {alertModal.type === "success" ? (
                    <CheckCircle2 className="h-6 w-6 text-white" />
                  ) : (
                    <AlertTriangle className="h-6 w-6 text-white" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3
                    id="aquatrack-alert-title"
                    className="text-sm sm:text-base font-black leading-snug"
                  >
                    {getBengaliTitle(alertModal.type, alertModal.title)}
                  </h3>
                  <p className="text-[11px] text-white/90 mt-0.5 font-medium">
                    {alertModal.type === "success"
                      ? "Completed successfully • কাজটি সফলভাবে সম্পন্ন হয়েছে"
                      : "Action could not be completed • কাজটি সম্পন্ন হয়নি"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAlertModal(null)}
                  className="h-8 w-8 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0 cursor-pointer"
                  aria-label="Close message"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Body with English message + Bengali explanation */}
              <div className="p-5 space-y-3">
                {alertModal.description && (
                  <div
                    className={cn(
                      "rounded-xl border p-3.5 text-xs sm:text-sm font-semibold text-foreground leading-relaxed break-words",
                      alertModal.type === "success"
                        ? "border-emerald-500/25 bg-emerald-500/10"
                        : "border-rose-500/20 bg-rose-500/5"
                    )}
                  >
                    {alertModal.description}
                  </div>
                )}

                {bengaliHint && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 leading-relaxed">
                    {bengaliHint}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setAlertModal(null)}
                  className={cn(
                    "w-full h-11 rounded-xl font-black text-sm text-white shadow-md active:scale-[0.99] transition-all cursor-pointer",
                    alertModal.type === "success"
                      ? "bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-700 hover:to-teal-600"
                      : alertModal.type === "warning"
                      ? "bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600"
                      : "bg-gradient-to-r from-rose-600 to-red-500 hover:from-rose-700 hover:to-red-600"
                  )}
                >
                  {alertModal.type === "success" ? "Done / OK (ঠিক আছে)" : "OK, Got It (বুঝেছি)"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
