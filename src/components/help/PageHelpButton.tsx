"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  HelpCircle,
  Truck,
  Users,
  Boxes,
  RotateCcw,
  UserCheck,
  Wallet,
  Building2,
  ShoppingBag,
  TrendingUp,
  FileSpreadsheet,
  ShieldAlert,
  Settings,
  Droplets,
  Plus,
  Pencil,
  Trash2,
  ArrowRight,
  BookOpen,
  DollarSign,
  CheckCircle2,
  Filter,
  Search,
} from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";

interface HelpCard {
  badge: string;
  title: string;
  bn: string;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface PageHelpConfig {
  title: string;
  titleBn: string;
  summary: string;
  summaryBn: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
  flow?: string[];
  cards: HelpCard[];
  tip?: { en: string; bn: string };
}

const ADMIN_PAGE_HELP: Record<string, PageHelpConfig> = {
  "/orders": {
    title: "Orders & Delivery",
    titleBn: "অর্ডার ও ডেলিভারি",
    summary: "Book regular or one-time orders, assign staff, mark delivered, or handle returns.",
    summaryBn: "নিয়মিত বা একবারের অর্ডার বুক করুন, স্টাফ দিন, ডেলিভারি ও রিটার্ন করুন।",
    gradient: "from-sky-500 via-blue-600 to-indigo-600",
    icon: Truck,
    flow: ["New Order", "Assign Staff", "Deliver & Collect", "Done"],
    cards: [
      {
        badge: "+ New Order",
        title: "Regular or One-Time",
        bn: "নিয়মিত কাস্টমার বা একবারের গেস্ট অর্ডার বুক করুন।",
        color: "bg-sky-500",
        icon: Plus,
      },
      {
        badge: "Filters",
        title: "Find Orders Fast",
        bn: "Paid, Due, Delivered, One-Time বা নাম দিয়ে খুঁজুন।",
        color: "bg-indigo-500",
        icon: Filter,
      },
      {
        badge: "Edit",
        title: "Fix Mistakes",
        bn: "ভুল সংখ্যা, স্টাফ বা Paid/Unpaid ঠিক করুন।",
        color: "bg-amber-500",
        icon: Pencil,
      },
      {
        badge: "Return",
        title: "Item Return",
        bn: "মাল ফেরত এলে স্টক ও টাকা নিজেই ঠিক হয়ে যাবে।",
        color: "bg-emerald-500",
        icon: RotateCcw,
      },
    ],
    tip: {
      en: "Dates always use Indian Standard Time (IST).",
      bn: "সব তারিখ ভারতীয় সময় (IST) অনুযায়ী চলে।",
    },
  },
  "/customers": {
    title: "Customers & Khata",
    titleBn: "কাস্টমার ও খাতা",
    summary: "See customer dues, one-time dues, jars at house, security deposit, and full khata.",
    summaryBn: "কাস্টমারের বাকি, একবারের অর্ডারের বাকি, জার এবং জামানত এক জায়গায় দেখুন।",
    gradient: "from-emerald-500 via-teal-500 to-cyan-600",
    icon: Users,
    flow: ["Search / Due Only", "Open Khata", "Collect / Jars / Deposit"],
    cards: [
      {
        badge: "Collect ₹",
        title: "Receive Payment",
        bn: "বাকি টাকা আদায় করুন — Orders ও Staff-এও PAID হয়ে যাবে।",
        color: "bg-emerald-500",
        icon: DollarSign,
      },
      {
        badge: "Jars",
        title: "Add / Edit Jars",
        bn: "কার্ড বা খাতা থেকেই আগের জার যোগ বা ঠিক করুন।",
        color: "bg-amber-500",
        icon: Droplets,
      },
      {
        badge: "+ Prev. Due",
        title: "Add Old Due",
        bn: "অ্যাপ শুরুর আগের বাকি (OPEN- বিল) যোগ করুন অডিট সহ।",
        color: "bg-rose-500",
        icon: Plus,
      },
      {
        badge: "Deposit",
        title: "Security Deposit (₹150)",
        bn: "জারের ফেরতযোগ্য জামানত আলাদাভাবে রাখুন বা ফেরত দিন।",
        color: "bg-orange-500",
        icon: Wallet,
      },
    ],
    tip: {
      en: "Unpaid One-Time orders appear at the top under Due Only.",
      bn: "বাকি থাকা One-Time অর্ডারগুলো উপরেই দেখা যাবে।",
    },
  },
  "/inventory": {
    title: "Stock & Empty Jars",
    titleBn: "স্টক ও খালি জার",
    summary: "Manage Filled vs Empty stock strictly for 20ltr local jar. Bisleri is normal bottles.",
    summaryBn: "খালি ও ভর্তি হিসাব শুধু 20ltr local jar-এর জন্য। Bisleri সাধারণ বোতল।",
    gradient: "from-amber-500 via-orange-500 to-sky-600",
    icon: Boxes,
    flow: ["Empty (খালি)", "Refill (Pick Vendor)", "Filled (ভর্তি) + Salary"],
    cards: [
      {
        badge: "Refill Jars",
        title: "Move Empty → Filled",
        bn: "রিফিল করে ভেন্ডর বাছলে স্টক, বেতন ও ভেন্ডর খাতা আপডেট হবে।",
        color: "bg-indigo-500",
        icon: Droplets,
      },
      {
        badge: "+ Add Stock",
        title: "Filled / Empty / Customers",
        bn: "20ltr local jar-এর কোন স্টক বাড়াবেন তা সহজেই বাছুন।",
        color: "bg-emerald-500",
        icon: Plus,
      },
      {
        badge: "Edit",
        title: "Update Item Info",
        bn: "পণ্যের নাম, দাম বা স্টক সরাসরি পরিবর্তন করুন।",
        color: "bg-sky-500",
        icon: Pencil,
      },
    ],
  },
  "/jars": {
    title: "Jar Tracking",
    titleBn: "জার হিসাব",
    summary: "See which customer holds 20L local jars, store stock, and full movement history.",
    summaryBn: "কোন কাস্টমারের কাছে কত জার আছে, গোডাউনের স্টক এবং ইতিহাস দেখুন।",
    gradient: "from-cyan-500 to-blue-600",
    icon: RotateCcw,
    flow: ["Customers", "Store Stock", "History"],
    cards: [
      {
        badge: "+ Add Prev. Jars",
        title: "Record Old Jars",
        bn: "আগে থেকেই থাকা জার কাস্টমারের নামে যোগ করুন।",
        color: "bg-amber-500",
        icon: Plus,
      },
      {
        badge: "Refill",
        title: "Empty → Filled",
        bn: "খালি জার রিফিল করে ভর্তি স্টকে যোগ করুন।",
        color: "bg-emerald-500",
        icon: Droplets,
      },
      {
        badge: "Search",
        title: "Find Any Customer",
        bn: "নাম, ফোন বা এলাকা দিয়ে দ্রুত খুঁজুন।",
        color: "bg-sky-500",
        icon: Search,
      },
    ],
  },
  "/staff": {
    title: "Staff & Deliveries",
    titleBn: "স্টাফ ও ডেলিভারি",
    summary: "Assign orders, track daily deliveries, and return collected empty jars to godown.",
    summaryBn: "অর্ডার ভাগ করে দিন, ডেলিভারি দেখুন এবং খালি জার গোডাউনে জমা নিন।",
    gradient: "from-blue-600 to-indigo-600",
    icon: UserCheck,
    flow: ["Assign Order", "Staff Delivers", "Return Jars → Empty"],
    cards: [
      {
        badge: "Assign",
        title: "Give Order to Staff",
        bn: "উপরে থাকা অর্ডারগুলো স্টাফদের ভাগ করে দিন।",
        color: "bg-emerald-500",
        icon: Truck,
      },
      {
        badge: "Return",
        title: "Return Jars to Godown",
        bn: "ফেরত আসা জার সরাসরি EMPTY (খালি) স্টকে জমা হবে।",
        color: "bg-amber-500",
        icon: RotateCcw,
      },
      {
        badge: "+ Add Staff",
        title: "New Staff Account",
        bn: "নাম লিখলেই আগের স্টাফের নাম দেখাবে ডবল এড়াতে।",
        color: "bg-sky-500",
        icon: Plus,
      },
    ],
  },
  "/payroll": {
    title: "Salary & Advance",
    titleBn: "বেতন ও অগ্রিম",
    summary: "Track Jar Delivery, Petty Delivery, Refilling, Advances (Give & Return), and Payouts.",
    summaryBn: "জার ডেলিভারি, পেটি, রিফিলিং, অগ্রিম (দেওয়া/ফেরত) ও বেতনের খাতা।",
    gradient: "from-purple-500 to-indigo-600",
    icon: Wallet,
    flow: ["Log Work", "Advance (Give/Return)", "Pay Staff"],
    cards: [
      {
        badge: "Log Work",
        title: "Add / Edit Daily Count",
        bn: "কাজের সংখ্যা ও রিফিল ভেন্ডর যোগ বা ঠিক করুন।",
        color: "bg-sky-500",
        icon: Plus,
      },
      {
        badge: "Advance",
        title: "Give or Return Advance",
        bn: "অগ্রিম দিন (+₹) অথবা ফেরত এলে Return Advance চাপুন।",
        color: "bg-amber-500",
        icon: DollarSign,
      },
      {
        badge: "Khata",
        title: "Full Salary Ledger",
        bn: "প্রতিদিনের কাজ, অগ্রিম ও পেমেন্টের সম্পূর্ণ খাতা।",
        color: "bg-indigo-500",
        icon: BookOpen,
      },
      {
        badge: "Pay Staff",
        title: "Auto-Deduct Advance",
        bn: "বেতন দেওয়ার সময় বাকি অগ্রিম নিজেই কেটে নেবে।",
        color: "bg-emerald-500",
        icon: CheckCircle2,
      },
    ],
  },
  "/suppliers": {
    title: "Vendors & Buying",
    titleBn: "ভেন্ডর ও মাল কেনা",
    summary: "See Bought, Paid, Due, and Jar Fill-up count right on every vendor card.",
    summaryBn: "ভেন্ডর কার্ডেই কেনা, পরিশোধ, বাকি ও জার রিফিল সংখ্যা দেখুন।",
    gradient: "from-cyan-500 to-blue-600",
    icon: Building2,
    flow: ["New PO", "Pay Due", "Audit & Fix Fill-ups"],
    cards: [
      {
        badge: "Pay",
        title: "Clear Vendor Due",
        bn: "ভেন্ডরের বাকি টাকা পরিশোধ করে ০ করুন।",
        color: "bg-sky-500",
        icon: DollarSign,
      },
      {
        badge: "New PO",
        title: "Buy Stock",
        bn: "নতুন মাল কেনার হিসাব যোগ করুন।",
        color: "bg-emerald-500",
        icon: Plus,
      },
      {
        badge: "Audit",
        title: "Vendor Khata & Fill-ups",
        bn: "জার রিফিল সংখ্যা দেখুন; পেন্সিল দিয়ে এডিট বা ডিলিট করুন।",
        color: "bg-indigo-500",
        icon: Pencil,
      },
      {
        badge: "Revert",
        title: "Undo Wrong Fill-up",
        bn: "ভুল রিফিল বাতিল করলে স্টক ও কাজ অটো ঠিক হবে।",
        color: "bg-rose-500",
        icon: Trash2,
      },
    ],
  },
  "/purchases": {
    title: "Buy Stock (PO)",
    titleBn: "মাল কেনা",
    summary: "Record wholesale purchases from water plants and vendors.",
    summaryBn: "ভেন্ডর থেকে কেনা মালের হিসাব রাখুন এবং স্টকে যোগ করুন।",
    gradient: "from-blue-500 to-indigo-600",
    icon: ShoppingBag,
    cards: [
      {
        badge: "+ Add Product",
        title: "Pick Products",
        bn: "রঙিন কার্ড থেকে পণ্য, সংখ্যা ও রেট বসান।",
        color: "bg-sky-500",
        icon: Plus,
      },
      {
        badge: "Paid Now",
        title: "Mark Paid Immediately",
        bn: "সাথে সাথে টাকা দিলে টিক দিন — বাকি দেখাবে না।",
        color: "bg-emerald-500",
        icon: CheckCircle2,
      },
    ],
  },
  "/sales": {
    title: "Money & Sales",
    titleBn: "আয় ও বিক্রি",
    summary: "Track total sold, collected, pending dues, and money spent on buying.",
    summaryBn: "মোট বিক্রি, আদায়, বাকি এবং মাল কেনার খরচ তারিখ অনুযায়ী দেখুন।",
    gradient: "from-emerald-500 to-teal-600",
    icon: TrendingUp,
    cards: [
      {
        badge: "Date Filter",
        title: "Check Any Day",
        bn: "যেকোনো দিনের আয়, খরচ ও বাকি একসাথে দেখুন।",
        color: "bg-sky-500",
        icon: Filter,
      },
    ],
  },
  "/expenses": {
    title: "Expenses & Spent",
    titleBn: "খরচ ও হিসাব",
    summary: "Record fuel, repairs, tea, rent, and daily business expenses.",
    summaryBn: "তেল, গাড়ি মেরামত, ভাড়া ও প্রতিদিনের খরচ লিখে রাখুন।",
    gradient: "from-rose-500 to-orange-500",
    icon: FileSpreadsheet,
    cards: [
      {
        badge: "+ Add Expense",
        title: "Record Spending",
        bn: "খরচের পরিমাণ ও কারণ লিখে সেভ করুন।",
        color: "bg-rose-500",
        icon: Plus,
      },
    ],
  },
  "/audit-logs": {
    title: "Audit History",
    titleBn: "ভুল ও অডিট লগ",
    summary: "Permanent log of edits, reverts, opening dues, and critical actions.",
    summaryBn: "কে কখন কী পরিবর্তন বা বাতিল করেছে তার সম্পূর্ণ ইতিহাস।",
    gradient: "from-slate-600 to-slate-800",
    icon: ShieldAlert,
    cards: [
      {
        badge: "Search & Pages",
        title: "Trace Any Change",
        bn: "আগের এবং নতুন মান (old → new) মিলিয়ে দেখুন।",
        color: "bg-sky-500",
        icon: Search,
      },
    ],
  },
  "/settings": {
    title: "Business Settings",
    titleBn: "সেটিংস",
    summary: "Update company name, phone, address, and business logo.",
    summaryBn: "দোকানের নাম, ফোন, ঠিকানা ও লোগো পরিবর্তন করুন।",
    gradient: "from-blue-500 to-cyan-600",
    icon: Settings,
    cards: [
      {
        badge: "Save",
        title: "Update Details",
        bn: "পরিবর্তন করার পর Save বাটনে চাপুন।",
        color: "bg-emerald-500",
        icon: CheckCircle2,
      },
    ],
  },
};

const STAFF_TAB_HELP: Record<"deliveries" | "customers" | "salary", PageHelpConfig> = {
  deliveries: {
    title: "My Deliveries",
    titleBn: "আমার ডেলিভারি",
    summary: "See today's orders, previous due, deliver & collect money, or refill empty jars.",
    summaryBn: "আজকের অর্ডার দেখুন, আগের বাকি জানুন, ডেলিভারি ও জার রিফিল করুন।",
    gradient: "from-sky-500 via-blue-600 to-indigo-600",
    icon: Truck,
    flow: ["Pick Date (IST)", "Check Prev. Due", "Deliver & Collect"],
    cards: [
      {
        badge: "Prev. Due",
        title: "Check Old Balance",
        bn: "প্রতিটি কার্ডে আগের বাকি (লাল) ও আজকের বিল (নীল) দেখাবে।",
        color: "bg-rose-500",
        icon: DollarSign,
      },
      {
        badge: "Deliver",
        title: "Mark Delivered",
        bn: "কত জার দিলেন, কত খালি আনলেন ও কত টাকা পেলেন লিখুন।",
        color: "bg-emerald-500",
        icon: CheckCircle2,
      },
      {
        badge: "Refill Jars",
        title: "Empty → Filled",
        bn: "খালি জার রিফিল করে ভেন্ডর বাছুন — বেতনেও যোগ হবে।",
        color: "bg-indigo-500",
        icon: Droplets,
      },
    ],
  },
  customers: {
    title: "Customers (View & Collect)",
    titleBn: "কাস্টমার তালিকা",
    summary: "Show customer khata, collect pending due, or collect empty jars.",
    summaryBn: "কাস্টমারের খাতা দেখুন, বাকি টাকা নিন বা খালি জার সংগ্রহ করুন।",
    gradient: "from-emerald-500 to-teal-600",
    icon: Users,
    cards: [
      {
        badge: "Khata",
        title: "View History",
        bn: "আগের অর্ডার ও পেমেন্ট কাস্টমারকে দেখান (এডিট করা যাবে না)।",
        color: "bg-sky-500",
        icon: BookOpen,
      },
      {
        badge: "Collect Due",
        title: "Take Pending Money",
        bn: "বাকি টাকা নিলে সাথে সাথে ব্যালেন্স কমে যাবে।",
        color: "bg-emerald-500",
        icon: DollarSign,
      },
      {
        badge: "Collect Jar",
        title: "Return Empty Jar",
        bn: "সংগ্রহ করা জার সরাসরি EMPTY (খালি) স্টকে জমা হবে।",
        color: "bg-amber-500",
        icon: RotateCcw,
      },
    ],
  },
  salary: {
    title: "My Salary & Work",
    titleBn: "আমার বেতন ও কাজ",
    summary: "Tap any of the 3 colored buttons to log work and view your full salary khata.",
    summaryBn: "৩টি রঙিন বাটনে চাপ দিয়ে কাজ যোগ করুন এবং বেতনের খাতা দেখুন।",
    gradient: "from-purple-500 to-indigo-600",
    icon: Wallet,
    flow: ["Tap Button", "Enter Number", "See in Ledger"],
    cards: [
      {
        badge: "Jar Delivery",
        title: "Blue Button",
        bn: "কয়টি জার ডেলিভারি করলেন শুধু সংখ্যা লিখুন।",
        color: "bg-sky-500",
        icon: Truck,
      },
      {
        badge: "Petty Delivery",
        title: "Orange Button",
        bn: "কয়টি পেটি ডেলিভারি করলেন শুধু সংখ্যা লিখুন।",
        color: "bg-amber-500",
        icon: Droplets,
      },
      {
        badge: "Refilling",
        title: "Green Button",
        bn: "খালি → ভর্তি রিফিল ও ভেন্ডর বাছুন (খাতায় যোগ হবে)।",
        color: "bg-emerald-500",
        icon: Droplets,
      },
    ],
  },
};

export function PageHelpButton({
  staffSection,
}: {
  staffSection?: "deliveries" | "customers" | "salary";
}) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = React.useState(false);

  // Never show on Home Dashboard (/dashboard) or the Guide page itself (/guide)
  if (!staffSection && (pathname === "/dashboard" || pathname === "/guide")) {
    return null;
  }

  let config: PageHelpConfig | undefined;
  if (staffSection) {
    config = STAFF_TAB_HELP[staffSection];
  } else {
    const matchKey = Object.keys(ADMIN_PAGE_HELP).find(
      (k) => pathname === k || pathname.startsWith(`${k}/`)
    );
    if (matchKey) config = ADMIN_PAGE_HELP[matchKey];
  }

  if (!config) return null;
  const HeaderIcon = config.icon;

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shadow-sm active:scale-95 transition-all cursor-pointer shrink-0"
        title="How to use this page (সাহায্য)"
        aria-label="Page Help"
      >
        <HelpCircle className="h-3.5 w-3.5 stroke-[2.5]" />
        <span className="hidden xs:inline">Help</span>
      </button>

      <Dialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={`${config.title} (${config.titleBn})`}
        description="Quick visual guide • সহজ ব্যবহার সহায়িকা"
      >
        <div className="space-y-3">
          {/* Vibrant Summary Banner */}
          <div
            className={`rounded-2xl bg-gradient-to-r ${config.gradient} text-white p-3.5 shadow-sm flex items-start gap-3`}
          >
            <div className="h-10 w-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <HeaderIcon className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black leading-snug">{config.summary}</p>
              <p className="text-[11px] text-white/90 font-semibold mt-0.5 leading-snug">
                {config.summaryBn}
              </p>
            </div>
          </div>

          {/* Simple Flow Strip */}
          {config.flow && config.flow.length > 0 && (
            <div className="flex items-center justify-center gap-1 flex-wrap rounded-xl bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 p-2">
              {config.flow.map((step, i) => (
                <React.Fragment key={step}>
                  <span className="px-2 py-1 rounded-lg bg-sky-100 dark:bg-sky-900/40 text-sky-900 dark:text-sky-200 text-[10px] font-black">
                    {step}
                  </span>
                  {i < config.flow!.length - 1 && (
                    <ArrowRight className="h-3 w-3 text-sky-500 shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

          {/* Color-Coded Action Cards */}
          <div className="space-y-2">
            {config.cards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.badge}
                  className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 flex items-center gap-2.5 shadow-xs"
                >
                  <div
                    className={`h-10 w-10 rounded-xl ${card.color} text-white flex items-center justify-center shrink-0 shadow-xs`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md ${card.color} text-white text-[9px] font-black`}
                      >
                        {card.badge}
                      </span>
                      <span className="text-xs font-black text-slate-900 dark:text-white">
                        {card.title}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                      {card.bn}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {config.tip && (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
              💡 {config.tip.en} • {config.tip.bn}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {!staffSection ? (
              <Link
                href="/guide"
                onClick={() => setIsOpen(false)}
                className="inline-flex items-center gap-1.5 text-xs font-black text-sky-700 dark:text-sky-300 hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Full App Guide (সম্পূর্ণ সহায়িকা)</span>
              </Link>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-black cursor-pointer"
            >
              Got It (বুঝেছি)
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
