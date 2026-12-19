"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scroll-lock";

export interface DialogProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function Dialog({
  isOpen,
  onClose,
  title,
  description,
  children,
  className,
}: DialogProps) {
  React.useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    lockBodyScroll();
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      unlockBodyScroll();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
      {/* Crisp high-contrast backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
      />

      {/* Keyboard-safe Mobile Sheet / Desktop Modal Card */}
      <div
        className={cn(
          "relative z-50 w-full max-w-lg max-h-[92dvh] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl border-t-2 sm:border-2 border-sky-200/90 dark:border-sky-700/60 bg-gradient-to-b from-white via-white to-sky-50/35 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 p-4 pb-6 sm:p-6 shadow-2xl scroll-pb-24 animate-in slide-in-from-bottom-6 sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200",
          className
        )}
      >
        {/* Top Orders-matched Sky→Blue→Indigo accent strip */}
        <div className="-mx-4 -mt-4 mb-3.5 sm:-mx-6 sm:-mt-6 sm:mb-4 h-1.5 bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 rounded-t-3xl sm:rounded-t-2xl" />

        {/* Mobile drag pill */}
        <div className="flex justify-center -mt-1.5 mb-2 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-4 sm:right-4 sm:top-5 flex h-9 w-9 min-h-[36px] min-w-[36px] items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 transition-colors touch-manipulation cursor-pointer shadow-xs"
          aria-label="Close dialog"
        >
          <X className="h-4.5 w-4.5 stroke-[2.5]" />
        </button>

        {(title || description) && (
          <div className="space-y-1 mb-4 pr-11 pb-3 border-b border-sky-100 dark:border-slate-800">
            {title && (
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                {title}
              </h2>
            )}
            {description && (
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400">{description}</p>
            )}
          </div>
        )}

        <div className="space-y-3">{children}</div>
      </div>
    </div>,
    document.body
  );
}
