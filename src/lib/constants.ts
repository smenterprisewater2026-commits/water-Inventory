import { UserRole, UserPermissions } from "@/types/auth.types";
import {
  LayoutDashboard,
  Users,
  Building2,
  ShoppingBag,
  Boxes,
  Truck,
  RotateCcw,
  UserCheck,
  FileSpreadsheet,
  Settings,
  TrendingUp,
  BookOpen,
  ShieldAlert,
  Wallet,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  isImplemented: boolean;
  moduleNumber: number;
  roles: UserRole[];
  requiredPermission?: keyof UserPermissions;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAVIGATION_GROUPS: NavGroup[] = [
  {
    label: "DAILY WORK (প্রতিদিনের কাজ)",
    items: [
      {
        title: "Home (হোম)",
        href: "/dashboard",
        icon: LayoutDashboard,
        isImplemented: true,
        moduleNumber: 1,
        roles: ["owner", "staff"],
      },
      {
        title: "Orders (অর্ডার)",
        href: "/orders",
        icon: Truck,
        isImplemented: true,
        moduleNumber: 8,
        roles: ["owner", "staff"],
        requiredPermission: "canManageOrders",
      },
      {
        title: "Customers & Due (কাস্টমার ও খাতা)",
        href: "/customers",
        icon: Users,
        isImplemented: true,
        moduleNumber: 2,
        roles: ["owner", "staff"],
        requiredPermission: "canManageCustomers",
      },
      {
        title: "Stock & Empty Jars (স্টক ও জার)",
        href: "/inventory",
        icon: Boxes,
        isImplemented: true,
        moduleNumber: 5,
        roles: ["owner", "staff"],
        requiredPermission: "canWarehouse",
      },
      {
        title: "Staff Delivery (স্টাফ ডেলিভারি)",
        href: "/staff",
        icon: UserCheck,
        isImplemented: true,
        moduleNumber: 11,
        roles: ["owner"],
      },
      {
        title: "Salary & Advance (বেতন ও অগ্রিম)",
        href: "/payroll",
        icon: Wallet,
        isImplemented: true,
        moduleNumber: 12,
        roles: ["owner"],
      },
      {
        title: "Vendors & Buying (ভেন্ডর ও মাল)",
        href: "/suppliers",
        icon: Building2,
        isImplemented: true,
        moduleNumber: 3,
        roles: ["owner"],
      },
      {
        title: "Money & Sales (আয় ও বিক্রি)",
        href: "/sales",
        icon: TrendingUp,
        isImplemented: true,
        moduleNumber: 13,
        roles: ["owner"],
      },
    ],
  },
  {
    label: "HELP (সহায়িকা)",
    items: [
      {
        title: "App Guide (ব্যবহার সহায়িকা)",
        href: "/guide",
        icon: BookOpen,
        isImplemented: true,
        moduleNumber: 99,
        roles: ["owner", "staff"],
      },
    ],
  },
  {
    label: "MORE / ADVANCED (আরো অপশন)",
    items: [
      {
        title: "Jar Tracking (জার হিসাব)",
        href: "/jars",
        icon: RotateCcw,
        isImplemented: true,
        moduleNumber: 10,
        roles: ["owner", "staff"],
      },
      {
        title: "Buy Stock / PO (মাল কেনা)",
        href: "/purchases",
        icon: ShoppingBag,
        isImplemented: true,
        moduleNumber: 7,
        roles: ["owner"],
      },
      {
        title: "Expenses (খরচ)",
        href: "/expenses",
        icon: FileSpreadsheet,
        isImplemented: true,
        moduleNumber: 14,
        roles: ["owner"],
      },
      {
        title: "Products (পণ্য তালিকা)",
        href: "/products",
        icon: ShoppingBag,
        isImplemented: true,
        moduleNumber: 6,
        roles: ["owner"],
      },
      {
        title: "Audit History (অডিট লগ)",
        href: "/audit-logs",
        icon: ShieldAlert,
        isImplemented: true,
        moduleNumber: 20,
        roles: ["owner"],
      },
      {
        title: "Settings (সেটিংস)",
        href: "/settings",
        icon: Settings,
        isImplemented: true,
        moduleNumber: 21,
        roles: ["owner"],
      },
    ],
  },
];
