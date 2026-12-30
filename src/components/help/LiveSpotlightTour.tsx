"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, X, CheckCircle2 } from "lucide-react";

export interface SpotlightStep {
  selector: string;
  title: string;
  titleBn: string;
  hint: string;
  hintBn: string;
}

interface LiveSpotlightTourProps {
  isOpen: boolean;
  steps: SpotlightStep[];
  onClose: () => void;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ResolvedStep {
  el: HTMLElement;
  step: SpotlightStep;
}

/**
 * Discovers visible tour targets on the live page.
 * Uses curated `steps` first; if none match (e.g. secondary pages), falls back
 * to highlighting actual visible buttons/tabs/inputs inside `<main>` so every
 * page always gets a real on-screen spotlight tour!
 */
function resolveVisibleSteps(curated: SpotlightStep[]): ResolvedStep[] {
  if (typeof document === "undefined") return [];

  const isElVisible = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    return (
      r.width > 12 &&
      r.height > 12 &&
      style.visibility !== "hidden" &&
      style.display !== "none" &&
      style.opacity !== "0"
    );
  };

  const found: ResolvedStep[] = [];
  const used = new Set<HTMLElement>();

  for (const step of curated) {
    const matches = Array.from(document.querySelectorAll<HTMLElement>(step.selector));
    const vis = matches.find((m) => isElVisible(m) && !used.has(m));
    if (vis) {
      used.add(vis);
      found.push({ el: vis, step });
    }
  }

  // Fallback: auto-discover real visible primary buttons/tabs inside <main>
  if (found.length === 0) {
    const root = document.querySelector("main") || document.body;
    const candidates = Array.from(
      root.querySelectorAll<HTMLElement>("button, a[href], input[type='search'], input[placeholder]")
    );
    const seenLabels = new Set<string>();
    for (const el of candidates) {
      if (found.length >= 6) break;
      if (!isElVisible(el)) continue;
      if (el.closest("[data-tour-ignore]")) continue;
      const text = (
        el.getAttribute("aria-label") ||
        el.textContent ||
        el.getAttribute("placeholder") ||
        ""
      )
        .replace(/\s+/g, " ")
        .trim();
      if (!text || text.length < 2 || text.length > 42) continue;
      const key = text.toLowerCase();
      if (seenLabels.has(key)) continue;
      seenLabels.add(key);
      const isInput = el.tagName.toLowerCase() === "input";
      found.push({
        el,
        step: {
          selector: "",
          title: text,
          titleBn: isInput ? "এখানে লিখুন বা খুঁজুন" : "এই বাটনে চাপুন",
          hint: isInput
            ? "Type here to search or enter information."
            : "Tap this real button on the screen to use it.",
          hintBn: isInput
            ? "খুঁজতে বা তথ্য লিখতে এখানে টাইপ করুন।"
            : "কাজটি করতে স্ক্রিনের এই আসল বাটনে চাপুন।",
        },
      });
    }
  }

  return found;
}

export function LiveSpotlightTour({ isOpen, steps, onClose }: LiveSpotlightTourProps) {
  const [mounted, setMounted] = React.useState(false);
  const [resolved, setResolved] = React.useState<ResolvedStep[]>([]);
  const [index, setIndex] = React.useState(0);
  const [rect, setRect] = React.useState<RectBox | null>(null);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // Resolve real DOM elements whenever tour opens
  React.useEffect(() => {
    if (!isOpen) {
      setResolved([]);
      setIndex(0);
      setRect(null);
      return;
    }
    const list = resolveVisibleSteps(steps);
    setResolved(list);
    setIndex(0);
  }, [isOpen, steps]);

  const active = resolved[index];

  // Scroll active real element into view and track its exact bounding box
  React.useEffect(() => {
    if (!isOpen || !active) return;
    const el = active.el;

    try {
      el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    } catch {
      el.scrollIntoView();
    }

    const updateRect = () => {
      const r = el.getBoundingClientRect();
      const pad = 6;
      setRect({
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(window.innerWidth - 8, r.width + pad * 2),
        height: Math.min(window.innerHeight - 8, r.height + pad * 2),
      });
    };

    updateRect();
    const t1 = setTimeout(updateRect, 180);
    const t2 = setTimeout(updateRect, 420);
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [isOpen, active]);

  React.useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setIndex((i) => Math.min(resolved.length - 1, i + 1));
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose, resolved.length]);

  if (!mounted || !isOpen) return null;

  if (resolved.length === 0) {
    return createPortal(
      <div className="fixed inset-0 z-[200] bg-slate-950/65 flex items-center justify-center p-4">
        <div className="w-full max-w-xs rounded-2xl bg-white dark:bg-slate-900 border-2 border-amber-400 p-4 text-center space-y-3 shadow-2xl">
          <p className="text-sm font-black text-slate-900 dark:text-white">
            No buttons to highlight right now
          </p>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
            পেজটি লোড হলে আবার Help বাটনে চাপুন।
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full h-10 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-black cursor-pointer"
          >
            OK (ঠিক আছে)
          </button>
        </div>
      </div>,
      document.body
    );
  }

  const vw = typeof window !== "undefined" ? window.innerWidth : 390;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  // Smart tooltip placement: below element if space, else above
  const showBelow = rect ? rect.top + rect.height + 190 < vh : true;
  const tooltipStyle: React.CSSProperties = rect
    ? {
        position: "fixed",
        left: Math.max(12, Math.min(vw - 312, rect.left + rect.width / 2 - 150)),
        width: Math.min(300, vw - 24),
        ...(showBelow
          ? { top: Math.min(vh - 190, rect.top + rect.height + 14) }
          : { bottom: Math.max(12, vh - rect.top + 14) }),
      }
    : {
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 24,
      };

  return createPortal(
    <div className="fixed inset-0 z-[200] pointer-events-auto" role="dialog" aria-modal="true">
      {/* 4-panel dark backdrop surrounding the real illuminated button */}
      {rect ? (
        <>
          <div
            onClick={onClose}
            className="fixed left-0 right-0 top-0 bg-slate-950/65 transition-all duration-200"
            style={{ height: rect.top }}
          />
          <div
            onClick={onClose}
            className="fixed left-0 bg-slate-950/65 transition-all duration-200"
            style={{ top: rect.top, width: rect.left, height: rect.height }}
          />
          <div
            onClick={onClose}
            className="fixed right-0 bg-slate-950/65 transition-all duration-200"
            style={{
              top: rect.top,
              left: rect.left + rect.width,
              height: rect.height,
            }}
          />
          <div
            onClick={onClose}
            className="fixed left-0 right-0 bottom-0 bg-slate-950/65 transition-all duration-200"
            style={{ top: rect.top + rect.height }}
          />

          {/* Glowing pulsing yellow spotlight ring around the REAL button */}
          <div
            className="fixed rounded-2xl ring-4 ring-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.9)] pointer-events-none transition-all duration-200 animate-pulse"
            style={{
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }}
          />
        </>
      ) : (
        <div onClick={onClose} className="fixed inset-0 bg-slate-950/65" />
      )}

      {/* Simple Bilingual Instruction Card */}
      <div
        style={tooltipStyle}
        className="z-[201] rounded-2xl border-2 border-amber-400 bg-white dark:bg-slate-900 shadow-2xl p-3.5 space-y-2.5 transition-all duration-200"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="inline-block text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 uppercase">
              Step {index + 1} / {resolved.length} • 👆 দেখুন
            </span>
            <h3 className="text-sm font-black text-slate-900 dark:text-white mt-1 leading-tight">
              {active.step.title}
            </h3>
            <p className="text-xs font-bold text-sky-700 dark:text-sky-300 leading-tight mt-0.5">
              {active.step.titleBn}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/60 p-2 text-[11px] leading-snug space-y-0.5">
          <p className="font-bold text-slate-900 dark:text-white">{active.step.hint}</p>
          <p className="font-bold text-sky-800 dark:text-sky-300">{active.step.hintBn}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {index < resolved.length - 1 ? (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.min(resolved.length - 1, i + 1))}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer shadow-xs"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Done
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
