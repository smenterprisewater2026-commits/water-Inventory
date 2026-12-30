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
  const [viewportHeight, setViewportHeight] = React.useState<number | null>(null);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // Track visualViewport height so modals shrink cleanly above mobile virtual keyboard
  React.useEffect(() => {
    if (!isOpen || typeof window === "undefined" || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      setViewportHeight(Math.round(vv.height));
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      setViewportHeight(null);
    };
  }, [isOpen]);

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-[100] flex items-start pt-2 sm:pt-0 sm:items-center justify-center p-2 sm:p-4"
      style={viewportHeight ? { height: `${viewportHeight}px` } : { bottom: 0 }}
    >
      {/* Crisp high-contrast backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
      />

      {/* Keyboard-safe Mobile Sheet / Desktop Modal Card (Rich Sky-Blue Canvas) */}
      <div
        className={cn(
          "relative z-50 w-full max-w-lg max-h-[calc(100%-0.5rem)] sm:max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-2xl border-2 border-sky-400/80 dark:border-sky-500/60 bg-gradient-to-b from-sky-100 via-blue-50/95 to-indigo-100/85 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/70 p-4 pb-6 sm:p-6 shadow-2xl shadow-blue-950/25 scroll-pb-16 animate-in slide-in-from-top-4 sm:slide-in-from-top-0 sm:zoom-in-95 duration-200",
          className
        )}
      >
        {title || description ? (
          <div className="-mx-4 -mt-4 mb-4 sm:-mx-6 sm:-mt-6 sm:mb-5 px-4 pt-3 pb-3.5 sm:px-6 sm:py-4 bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white rounded-t-3xl sm:rounded-t-2xl shadow-md">
            {/* Mobile drag pill */}
            <div className="flex justify-center mb-2 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-white/45" />
            </div>

            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                {title && (
                  <h2 className="text-base sm:text-lg font-black text-white tracking-tight">
                    {title}
                  </h2>
                )}
                {description && (
                  <p className="text-xs font-medium text-sky-100">{description}</p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white hover:bg-rose-500 transition-colors touch-manipulation cursor-pointer shadow-xs"
                aria-label="Close dialog"
              >
                <X className="h-4.5 w-4.5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Bold top Sky→Blue→Indigo accent bar */}
            <div className="-mx-4 -mt-4 mb-3.5 sm:-mx-6 sm:-mt-6 sm:mb-4 h-2.5 bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 rounded-t-3xl sm:rounded-t-2xl" />

            {/* Mobile drag pill */}
            <div className="flex justify-center -mt-2 mb-2 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-sky-400/60 dark:bg-slate-700" />
            </div>

            <button
              type="button"
              onClick={onClose}
              className="absolute right-3 top-4 sm:right-4 sm:top-5 flex h-9 w-9 min-h-[36px] min-w-[36px] items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-500 text-white hover:from-rose-600 hover:to-red-600 transition-colors touch-manipulation cursor-pointer shadow-sm"
              aria-label="Close dialog"
            >
              <X className="h-4.5 w-4.5 stroke-[2.5]" />
            </button>
          </>
        )}

        <div className="space-y-3">{children}</div>
      </div>
    </div>,
    document.body
  );
}
