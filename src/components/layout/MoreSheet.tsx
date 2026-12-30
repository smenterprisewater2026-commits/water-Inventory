"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  X,
  Search,
  RotateCcw,
  Package,
  Building2,
  ShoppingBag,
  UserCheck,
  FileSpreadsheet,
  Settings,
  ShieldAlert,
  LogOut,
  User,
  Check,
  TrendingUp,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ResetDatabaseButton } from "@/components/layout/ResetDatabaseButton";
import { signOutAndReplaceLogin } from "@/lib/auth/logout";
import { lockBodyScroll, unlockBodyScroll } from "@/lib/scroll-lock";

interface MoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
}

interface DestinationItem {
  title: string;
  titleBn: string;
  href: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  ownerOnly?: boolean;
  requiredPermission?: "canPos" | "canWarehouse" | "canManageCustomers" | "canManageOrders";
  badge?: string;
  category: "operations" | "procurement" | "workforce" | "finance" | "system";
}

const DESTINATIONS: DestinationItem[] = [
  // Operations
  {
    title: "Inventory & Stock",
    titleBn: "মাল ও স্টক",
    href: "/inventory",
    description: "Stock levels & adjustments",
    icon: Package,
    badge: "Live",
    category: "operations",
  },
  {
    title: "Jar Tracking",
    titleBn: "জার হিসাব",
    href: "/jars",
    description: "Custody, damaged & scrap",
    icon: RotateCcw,
    badge: "Assets",
    category: "operations",
  },

  // Procurement
  {
    title: "Suppliers",
    titleBn: "সাপ্লায়ার",
    href: "/suppliers",
    description: "Water plants & vendors",
    icon: Building2,
    ownerOnly: true,
    category: "procurement",
  },
  {
    title: "Purchase Orders",
    titleBn: "মাল কেনা",
    href: "/purchases",
    description: "Stock receipts & POs",
    icon: ShoppingBag,
    ownerOnly: true,
    category: "procurement",
  },

  // Workforce
  {
    title: "Staff & Deliveries",
    titleBn: "স্টাফ ও ডেলিভারি",
    href: "/staff",
    description: "Drivers, jars & collections",
    icon: UserCheck,
    badge: "Team",
    category: "workforce",
  },
  {
    title: "Work & Payroll",
    titleBn: "কাজ ও বেতন হিসাব",
    href: "/payroll",
    description: "Jar, petty delivery & refilling",
    icon: FileSpreadsheet,
    badge: "Pay",
    ownerOnly: true,
    category: "workforce",
  },

  // Finance
  {
    title: "Sales & Report",
    titleBn: "বিক্রি ও হিসাব",
    href: "/sales",
    description: "Sold, collected, due & bought",
    icon: TrendingUp,
    badge: "Report",
    ownerOnly: true,
    category: "finance",
  },
  {
    title: "Expenses & Spent",
    titleBn: "খরচ ও হিসাব",
    href: "/expenses",
    description: "Purchases, salaries & daily",
    icon: FileSpreadsheet,
    badge: "Money",
    ownerOnly: true,
    category: "finance",
  },

  // System
  {
    title: "App Guide",
    titleBn: "ব্যবহার সহায়িকা",
    href: "/guide",
    description: "Easy step-by-step tutorial",
    icon: BookOpen,
    badge: "Help",
    category: "system",
  },
  {
    title: "Business Settings",
    titleBn: "সেটিংস",
    href: "/settings",
    description: "Company details & logo",
    icon: Settings,
    ownerOnly: true,
    category: "system",
  },
  {
    title: "Audit Trail",
    titleBn: "অডিট লগ",
    href: "/audit-logs",
    description: "Security & activity logs",
    icon: ShieldAlert,
    ownerOnly: true,
    category: "system",
  },
];

const CATEGORY_LABELS: Record<DestinationItem["category"], string> = {
  operations: "Stock & Jars • স্টক ও জার",
  procurement: "Buy Stock • মাল কেনা",
  workforce: "Staff & Salary • স্টাফ ও বেতন",
  finance: "Money & Sales • আয় ও বিক্রি",
  system: "Help & Settings • সহায়িকা ও সেটিংস",
};

const CATEGORY_STYLES: Record<
  DestinationItem["category"],
  {
    card: string;
    iconBox: string;
    badge: string;
    dot: string;
  }
> = {
  operations: {
    card: "bg-gradient-to-br from-sky-50 via-white to-blue-50/80 dark:from-sky-950/50 dark:via-slate-900 dark:to-blue-950/40 border-sky-300/80 dark:border-sky-700/60 hover:border-sky-500",
    iconBox: "bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-500/30",
    badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
  procurement: {
    card: "bg-gradient-to-br from-emerald-50 via-white to-teal-50/80 dark:from-emerald-950/50 dark:via-slate-900 dark:to-teal-950/40 border-emerald-300/80 dark:border-emerald-700/60 hover:border-emerald-500",
    iconBox: "bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-500/30",
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  workforce: {
    card: "bg-gradient-to-br from-indigo-50 via-white to-blue-50/80 dark:from-indigo-950/50 dark:via-slate-900 dark:to-blue-950/40 border-indigo-300/80 dark:border-indigo-700/60 hover:border-indigo-500",
    iconBox: "bg-gradient-to-br from-indigo-500 to-blue-600 text-white shadow-sm shadow-indigo-500/30",
    badge: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
    dot: "bg-indigo-500",
  },
  finance: {
    card: "bg-gradient-to-br from-amber-50 via-white to-orange-50/80 dark:from-amber-950/50 dark:via-slate-900 dark:to-orange-950/40 border-amber-300/80 dark:border-amber-700/60 hover:border-amber-500",
    iconBox: "bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/30",
    badge: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  system: {
    card: "bg-gradient-to-br from-slate-100 via-white to-sky-50/60 dark:from-slate-800/80 dark:via-slate-900 dark:to-slate-900 border-slate-300/90 dark:border-slate-700 hover:border-slate-500",
    iconBox: "bg-gradient-to-br from-slate-700 to-sky-700 text-white shadow-sm shadow-slate-500/30",
    badge: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
    dot: "bg-slate-600",
  },
};

export function MoreSheet({ isOpen, onClose }: MoreSheetProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { addToast } = useToast();
  const { user, permissions: sessionPermissions } = useAppSession();

  const [search, setSearch] = React.useState("");
  const userRole = user.role;
  const userName = user.name;
  const permissions = sessionPermissions;

  // Close when pathname changes
  const prevPathname = React.useRef(pathname);
  React.useEffect(() => {
    if (prevPathname.current !== pathname) {
      prevPathname.current = pathname;
      onClose();
    }
  }, [pathname, onClose]);

  // Reference-counted background scroll lock
  React.useEffect(() => {
    if (!isOpen) return;
    lockBodyScroll();
    return () => {
      unlockBodyScroll();
    };
  }, [isOpen]);

  const handleLogout = async () => {
    onClose();
    addToast({
      type: "info",
      title: "Signed Out",
      message: "You have been logged out of your session.",
    });
    await signOutAndReplaceLogin(router);
  };

  // Filter items based on search and permissions
  const filteredItems = React.useMemo(() => {
    return DESTINATIONS.filter((item) => {
      if (item.ownerOnly && userRole !== "owner") {
        return false;
      }
      if (userRole === "staff" && item.requiredPermission) {
        if (!permissions[item.requiredPermission]) {
          return false;
        }
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) ||
          item.titleBn.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          CATEGORY_LABELS[item.category].toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [search, userRole, permissions]);

  // Group filtered items by category
  const groupedItems = React.useMemo(() => {
    const groups: Partial<Record<keyof typeof CATEGORY_LABELS, DestinationItem[]>> = {};
    for (const item of filteredItems) {
      if (!groups[item.category]) {
        groups[item.category] = [];
      }
      groups[item.category]!.push(item);
    }
    return groups;
  }, [filteredItems]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end md:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="All Modules & Features"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs transition-opacity animate-in fade-in duration-150"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet Container */}
      <div className="relative z-10 flex flex-col w-full max-h-[88vh] bg-slate-50 dark:bg-slate-950 rounded-t-3xl shadow-2xl animate-in slide-in-from-bottom duration-200 safe-area-bottom overflow-hidden">
        {/* Vibrant Orders-Matched Sky→Blue→Indigo Header */}
        <div className="bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white px-4 pt-2.5 pb-3.5 shadow-md">
          {/* Drag handle */}
          <div className="pb-2 flex justify-center">
            <div className="h-1 w-10 bg-white/40 rounded-full" />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white border border-white/30 shadow-xs">
                <User className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-black text-sm text-white truncate">{userName}</span>
                  <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-white text-blue-700 shadow-xs">
                    {userRole}
                  </span>
                </div>
                <p className="text-[11px] text-sky-100 font-medium">All Modules & Tools • সব মেনু</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white hover:bg-white/30 active:scale-95 transition-all touch-manipulation cursor-pointer"
              aria-label="Close menu"
            >
              <X className="h-5 w-5 stroke-[2.5]" />
            </button>
          </div>

          {/* High-contrast Search Input inside header */}
          <div className="relative mt-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-sky-600 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search modules... (মেনু খুঁজুন)"
              className="w-full h-9 pl-9 pr-12 rounded-xl bg-white text-slate-900 placeholder:text-slate-400 text-xs font-semibold shadow-sm focus:outline-hidden focus:ring-2 focus:ring-white/60"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-blue-600 hover:text-blue-800 text-[11px] font-bold cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Compact 2-Column Colorful Module Grid */}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3.5">
          {Object.entries(groupedItems).length === 0 ? (
            <div className="text-center py-8 text-xs font-semibold text-muted-foreground">
              No matching modules found for &ldquo;{search}&rdquo;.
            </div>
          ) : (
            Object.entries(groupedItems).map(([category, items]) => {
              const catKey = category as keyof typeof CATEGORY_LABELS;
              const style = CATEGORY_STYLES[catKey];

              return (
                <div key={category} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 px-1">
                    <span className={cn("h-2 w-2 rounded-full", style.dot)} />
                    <h3 className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      {CATEGORY_LABELS[catKey]}
                    </h3>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive =
                        pathname === item.href || pathname.startsWith(`${item.href}/`);

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={onClose}
                          className={cn(
                            "relative flex flex-col gap-2 p-3 rounded-2xl border-2 transition-all touch-manipulation cursor-pointer active:scale-[0.97] shadow-xs",
                            isActive
                              ? "bg-gradient-to-br from-sky-500 via-blue-600 to-indigo-600 border-blue-700 text-white shadow-md shadow-blue-500/30"
                              : style.card
                          )}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div
                              className={cn(
                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                isActive ? "bg-white/25 text-white" : style.iconBox
                              )}
                            >
                              <Icon className="h-5 w-5" />
                            </div>

                            {isActive ? (
                              <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-full font-black bg-white text-blue-700 shadow-xs">
                                <Check className="h-2.5 w-2.5 stroke-[3]" />
                                Active
                              </span>
                            ) : (
                              item.badge && (
                                <span
                                  className={cn(
                                    "text-[9px] px-1.5 py-0.5 rounded-full font-black",
                                    style.badge
                                  )}
                                >
                                  {item.badge}
                                </span>
                              )
                            )}
                          </div>

                          <div className="min-w-0">
                            <p
                              className={cn(
                                "text-xs font-black leading-tight truncate",
                                isActive ? "text-white" : "text-slate-900 dark:text-slate-100"
                              )}
                            >
                              {item.title}
                            </p>
                            <p
                              className={cn(
                                "text-[10px] font-bold leading-tight mt-0.5 truncate",
                                isActive ? "text-sky-100" : "text-slate-600 dark:text-slate-400"
                              )}
                            >
                              {item.titleBn}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Crisp Footer Bar */}
        <div className="px-3 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 shadow-[0_-4px_16px_rgba(0,0,0,0.05)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-slate-700 dark:text-slate-300">
              Theme:
            </span>
            <ThemeToggle variant="segmented" />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1">
              <ResetDatabaseButton className="w-full h-9 text-xs font-black bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-400 hover:bg-rose-100" />
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 items-center justify-center gap-1.5 text-xs font-black text-white bg-gradient-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 px-4 rounded-xl shadow-sm active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
