"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Phone } from "lucide-react";

export interface ExistingNameItem {
  id: string;
  name: string;
  subtitle?: string | null;
  phone?: string | null;
}

interface ExistingNameHintProps {
  query: string;
  items: ExistingNameItem[];
  isLoading?: boolean;
  entityLabel: "customer" | "staff";
}

/**
 * Compact duplicate-check suggestion strip rendered directly under a Name input.
 * Shows existing names starting with (or containing) what the user typed — even a
 * single letter like "A" — sorted alphabetically. Designed to stay compact and
 * clearly visible right above the mobile virtual keyboard.
 */
export function ExistingNameHint({
  query,
  items,
  isLoading = false,
  entityLabel,
}: ExistingNameHintProps) {
  const cleanQuery = query.trim().toLowerCase();

  const sortedMatches = React.useMemo(() => {
    if (!cleanQuery) return [];
    const seen = new Set<string>();
    const filtered = items.filter((item) => {
      if (!item.name || seen.has(item.id)) return false;
      const nm = item.name.toLowerCase();
      if (nm.includes(cleanQuery)) {
        seen.add(item.id);
        return true;
      }
      return false;
    });

    // Prefix matches first, then alphabetical A → Z
    return filtered.sort((a, b) => {
      const aStarts = a.name.toLowerCase().startsWith(cleanQuery);
      const bStarts = b.name.toLowerCase().startsWith(cleanQuery);
      if (aStarts !== bStarts) return aStarts ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
  }, [items, cleanQuery]);

  if (!cleanQuery) return null;

  if (isLoading && sortedMatches.length === 0) {
    return (
      <div className="mt-1.5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/90 dark:bg-sky-950/40 px-2.5 py-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
        Checking existing {entityLabel} names...
      </div>
    );
  }

  if (sortedMatches.length === 0) {
    return (
      <div className="mt-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/30 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        <span>No existing {entityLabel} matching &ldquo;{query.trim()}&rdquo;</span>
      </div>
    );
  }

  return (
    <div className="mt-1.5 rounded-xl border-2 border-amber-400 dark:border-amber-600/80 bg-amber-50 dark:bg-amber-950/40 p-2 space-y-1.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wide text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          Existing {entityLabel}s ({sortedMatches.length}) — আগের নাম
        </span>
      </div>

      {/* Compact scrollable list stays cleanly above the mobile keyboard */}
      <div className="max-h-[110px] overflow-y-auto flex flex-wrap gap-1.5 pr-0.5">
        {sortedMatches.map((m) => (
          <div
            key={m.id}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/70 text-[11px] font-black text-slate-900 dark:text-white shadow-xs max-w-full"
          >
            <span className="truncate">{m.name}</span>
            {m.phone && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                <Phone className="h-2.5 w-2.5" />
                {m.phone}
              </span>
            )}
            {!m.phone && m.subtitle && (
              <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 truncate max-w-[90px]">
                • {m.subtitle}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
