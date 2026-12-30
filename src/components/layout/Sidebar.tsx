"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { NAVIGATION_GROUPS, NavItem } from "@/lib/constants";
import { Droplets, ChevronLeft, ChevronRight, ChevronDown, Lock } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ResetDatabaseButton } from "@/components/layout/ResetDatabaseButton";
import { useAppSession } from "@/components/providers/AppSessionProvider";

export interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  className?: string;
}

const GROUP_STYLES: Record<
  string,
  { dot: string; label: string; iconBg: string; iconText: string }
> = {
  "DAILY WORK (প্রতিদিনের কাজ)": {
    dot: "bg-sky-500",
    label: "text-sky-700 dark:text-sky-400",
    iconBg: "bg-sky-100 dark:bg-sky-500/20",
    iconText: "text-sky-600 dark:text-sky-300",
  },
  "HELP (সহায়িকা)": {
    dot: "bg-emerald-500",
    label: "text-emerald-700 dark:text-emerald-400",
    iconBg: "bg-emerald-100 dark:bg-emerald-500/20",
    iconText: "text-emerald-600 dark:text-emerald-300",
  },
  "MORE / ADVANCED (আরো অপশন)": {
    dot: "bg-slate-400",
    label: "text-slate-600 dark:text-slate-400",
    iconBg: "bg-slate-100 dark:bg-slate-800",
    iconText: "text-slate-600 dark:text-slate-300",
  },
};

const DEFAULT_GROUP_STYLE = {
  dot: "bg-sky-500",
  label: "text-sky-700 dark:text-sky-400",
  iconBg: "bg-sky-100 dark:bg-sky-500/20",
  iconText: "text-sky-600 dark:text-sky-300",
};

export function Sidebar({
  isCollapsed,
  onToggleCollapse,
  className,
}: SidebarProps) {
  const pathname = usePathname();
  const { logoUrl, user, permissions } = useAppSession();
  const [showAdvanced, setShowAdvanced] = React.useState(false);

  // Never flash owner-only modules while session is unknown or loading.
  const canSeeItem = React.useCallback(
    (item: NavItem) => {
      if (!user.id) return false;
      if (!item.roles.includes(user.role)) return false;
      if (user.role === "owner") return true;
      if (!item.requiredPermission) return true;
      return !!permissions[item.requiredPermission];
    },
    [user.id, user.role, permissions]
  );

  return (
    <aside
      className={cn(
        "relative flex flex-col border-r border-sky-200/80 dark:border-slate-700/80 bg-gradient-to-b from-white via-sky-50/40 to-white dark:from-slate-900 dark:via-slate-900 dark:to-slate-900 text-slate-900 dark:text-slate-100 transition-all duration-200 z-30 select-none shadow-sm",
        isCollapsed ? "w-[72px]" : "w-64",
        className
      )}
    >
      {/* Vibrant Orders-Matched Brand Header */}
      <div className="flex h-16 items-center px-3.5 bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white shadow-sm shrink-0">
        <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden w-full">
          {logoUrl ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-xs overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoUrl}
                alt="Business Logo"
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white border border-white/30 shadow-xs">
              <Droplets className="h-5 w-5" />
            </div>
          )}
          {!isCollapsed && (
            <div className="flex flex-col truncate">
              <span className="font-black text-sm tracking-tight text-white truncate">
                AquaTrack <span className="text-sky-100 font-bold">ERP</span>
              </span>
              <span className="text-[10px] text-sky-100/90 uppercase tracking-widest font-bold truncate">
                Distribution Hub
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Crisp Collapse Toggle Button */}
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute -right-3 top-[52px] z-40 hidden md:flex h-6 w-6 items-center justify-center rounded-full border border-sky-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-blue-600 dark:text-sky-300 shadow-md hover:bg-sky-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
      >
        {isCollapsed ? (
          <ChevronRight className="h-3.5 w-3.5 stroke-[2.5]" />
        ) : (
          <ChevronLeft className="h-3.5 w-3.5 stroke-[2.5]" />
        )}
      </button>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5 scrollbar-none">
        {NAVIGATION_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => canSeeItem(item));
          if (visibleItems.length === 0) return null;
          const style = GROUP_STYLES[group.label] || DEFAULT_GROUP_STYLE;
          const isAdvancedGroup = group.label.startsWith("MORE / ADVANCED");
          const hasActiveChild = visibleItems.some(
            (item) => pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`))
          );
          const isExpanded = !isAdvancedGroup || showAdvanced || hasActiveChild;

          return (
            <div key={group.label} className="space-y-1.5">
              {!isCollapsed &&
                (isAdvancedGroup ? (
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="w-full flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
                      <h4 className={cn("text-[10px] font-black uppercase tracking-wider", style.label)}>
                        {group.label}
                      </h4>
                    </div>
                    <ChevronDown
                      className={cn(
                        "h-3.5 w-3.5 text-slate-500 transition-transform",
                        isExpanded && "rotate-180"
                      )}
                    />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 px-2.5 mb-1">
                    <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
                    <h4
                      className={cn(
                        "text-[10px] font-black uppercase tracking-wider",
                        style.label
                      )}
                    >
                      {group.label}
                    </h4>
                  </div>
                ))}

              {isExpanded && (
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    pathname === item.href ||
                    (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
                  const isClickable = item.isImplemented;

                  if (!isClickable) {
                    return (
                      <div
                        key={item.title}
                        title={`${item.title} (Coming soon)`}
                        className={cn(
                          "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-400 cursor-not-allowed select-none",
                          isCollapsed && "justify-center px-0"
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0 opacity-60" />
                        {!isCollapsed && (
                          <div className="flex items-center justify-between flex-1 truncate">
                            <span className="truncate">{item.title}</span>
                            <Lock className="h-3 w-3 opacity-60 ml-2 shrink-0" />
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <Link
                      key={item.title}
                      href={item.href}
                      title={isCollapsed ? item.title : undefined}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-all select-none cursor-pointer active:scale-[0.98]",
                        isActive
                          ? "bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25 font-black"
                          : "text-slate-700 dark:text-slate-200 hover:bg-sky-100/70 dark:hover:bg-slate-800 font-bold",
                        isCollapsed && "justify-center px-0"
                      )}
                    >
                      <div
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                          isActive
                            ? "bg-white/20 text-white"
                            : cn(style.iconBg, style.iconText)
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      {!isCollapsed && (
                        <span className="truncate leading-snug">{item.title}</span>
                      )}
                    </Link>
                  );
                })}
              </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Clean Footer: Reset Database & Theme Toggle */}
      <div className="p-2.5 border-t border-sky-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900 space-y-2 shrink-0">
        <ResetDatabaseButton
          collapsed={isCollapsed}
          className="border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/50 font-black"
        />
        <div className="flex items-center justify-between gap-2 px-1">
          {!isCollapsed ? (
            <>
              <div className="flex flex-col min-w-0">
                <span className="text-[11px] font-black text-slate-800 dark:text-slate-100 truncate">
                  AquaTrack ERP
                </span>
                <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold">
                  ● v1.0 Live
                </span>
              </div>
              <ThemeToggle
                variant="pill"
                className="h-7 px-2 text-[11px] bg-sky-50 dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-bold"
              />
            </>
          ) : (
            <div className="w-full flex justify-center">
              <ThemeToggle className="h-8 w-8 bg-sky-50 dark:bg-slate-800 border-sky-200 dark:border-slate-700 text-slate-800 dark:text-slate-200" />
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
