"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Truck,
  Users,
  UserCheck,
  Grid,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface BottomNavProps {
  onOpenMore: () => void;
  isMoreOpen?: boolean;
}

interface BottomTabItem {
  label: string;
  labelBn: string;
  href?: string;
  icon: React.ComponentType<{ className?: string }>;
  isMore?: boolean;
}

const TABS: BottomTabItem[] = [
  {
    label: "Home",
    labelBn: "হোম",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Orders",
    labelBn: "অর্ডার",
    href: "/orders",
    icon: Truck,
  },
  {
    label: "Customers",
    labelBn: "গ্রাহক",
    href: "/customers",
    icon: Users,
  },
  {
    label: "Staff",
    labelBn: "স্টাফ",
    href: "/staff",
    icon: UserCheck,
  },
  {
    label: "Menu",
    labelBn: "মেনু",
    icon: Grid,
    isMore: true,
  },
];

export function BottomNav({ onOpenMore, isMoreOpen = false }: BottomNavProps) {
  const pathname = usePathname();

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 border-t border-white/25 shadow-[0_-8px_30px_rgba(37,99,235,0.28)] safe-area-bottom select-none transition-all"
      role="navigation"
      aria-label="Mobile Bottom Navigation"
    >
      <div className="flex h-16 items-center justify-around px-2 max-w-md mx-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;

          if (tab.isMore) {
            const isActive = isMoreOpen;
            return (
              <button
                key={tab.label}
                type="button"
                onClick={onOpenMore}
                className={cn(
                  "relative flex flex-1 flex-col items-center justify-center py-1 px-1 min-h-[52px] rounded-2xl transition-all duration-200 touch-manipulation cursor-pointer active:scale-90",
                  isActive ? "text-white font-black" : "text-sky-100 hover:text-white"
                )}
                aria-label="Open navigation menu"
                aria-expanded={isMoreOpen}
              >
                <div
                  className={cn(
                    "relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200",
                    isActive
                      ? "bg-white text-blue-700 shadow-lg scale-105"
                      : "hover:bg-white/15 text-sky-100"
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span
                  className={cn(
                    "text-[10px] mt-1 tracking-tight transition-colors",
                    isActive ? "text-white font-black" : "text-sky-100 font-semibold"
                  )}
                >
                  {tab.label}
                </span>
              </button>
            );
          }

          const isActive =
            tab.href === "/dashboard"
              ? pathname === "/dashboard"
              : tab.href
              ? pathname === tab.href || pathname.startsWith(`${tab.href}/`)
              : false;

          return (
            <Link
              key={tab.label}
              href={tab.href!}
              className={cn(
                "relative flex flex-1 flex-col items-center justify-center py-1 px-1 min-h-[52px] rounded-2xl transition-all duration-200 touch-manipulation active:scale-90",
                isActive ? "text-white font-black" : "text-sky-100 hover:text-white"
              )}
            >
              <div
                className={cn(
                  "relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200",
                  isActive
                    ? "bg-white text-blue-700 shadow-lg scale-105"
                    : "hover:bg-white/15 text-sky-100"
                )}
              >
                <Icon className="h-5 w-5" />
              </div>
              <span
                className={cn(
                  "text-[10px] mt-1 tracking-tight transition-colors",
                  isActive ? "text-white font-black" : "text-sky-100 font-semibold"
                )}
              >
                {tab.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

