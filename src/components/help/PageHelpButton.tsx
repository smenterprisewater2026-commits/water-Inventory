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
  ArrowRight,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
} from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";

interface MockButton {
  label: string;
  color: string;
  target?: boolean; // Gets the pulsing "TAP HERE" highlight & pointer
}

interface HelpSlide {
  stepTitle: string;
  stepTitleBn: string;
  shortHint: string;
  shortHintBn: string;
  screenTitle: string;
  /** Optional mini visual calendar grid showing how to tap a date to book */
  mockCalendar?: {
    month: string;
    days: Array<{ num: string; target?: boolean; hasOrders?: boolean }>;
  };
  /** Mini visual mockup row representing what the user sees on the phone */
  mockTop?: Array<{ label: string; value: string; color: string }>;
  mockButtons: MockButton[];
  resultText?: string;
  resultTextBn?: string;
}

interface PageHelpConfig {
  title: string;
  titleBn: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
  slides: HelpSlide[];
}

const ADMIN_PAGE_HELP: Record<string, PageHelpConfig> = {
  "/orders": {
    title: "Orders",
    titleBn: "অর্ডার",
    gradient: "from-sky-500 via-blue-600 to-indigo-600",
    icon: Truck,
    slides: [
      {
        stepTitle: "1. Tap a Date on the Calendar",
        stepTitleBn: "ক্যালেন্ডারে তারিখ বেছে নিন",
        shortHint: "Tap any date (e.g. 31) on the calendar, then tap '+ Book for this Date'.",
        shortHintBn: "ক্যালেন্ডারে যেকোনো তারিখে (যেমন ৩১) চাপুন, তারপর '+ Book' বাটনে চাপুন।",
        screenTitle: "Orders Calendar (IST)",
        mockCalendar: {
          month: "December 2026",
          days: [
            { num: "28" },
            { num: "29", hasOrders: true },
            { num: "30", hasOrders: true },
            { num: "31", target: true, hasOrders: true },
            { num: "1" },
            { num: "2" },
            { num: "3" },
          ],
        },
        mockButtons: [
          { label: "+ Book for 31 Dec", color: "bg-sky-600", target: true },
        ],
        resultText: "Sets the new order directly for that exact date!",
        resultTextBn: "নতুন অর্ডারটি ঠিক সেই তারিখেই বুক হয়ে যাবে।",
      },
      {
        stepTitle: "2. Regular or One-Time Order",
        stepTitleBn: "নিয়মিত বা একবারের (One-Time) অর্ডার",
        shortHint: "Pick 'Regular' for saved customer, or 'One-Time' for guest name & phone.",
        shortHintBn: "আগের কাস্টমারের জন্য Regular, নতুন গেস্টের জন্য One-Time বাছুন।",
        screenTitle: "Order Popup Top",
        mockButtons: [
          { label: "Regular Customer", color: "bg-sky-600" },
          { label: "One-Time Guest", color: "bg-amber-500", target: true },
        ],
        resultText: "Unpaid one-time orders appear under Customers → Due Only.",
        resultTextBn: "বাকি থাকলে Customers → Due Only-তে দেখাবে।",
      },
      {
        stepTitle: "3. Add Items, Staff & Save",
        stepTitleBn: "মাল, সংখ্যা ও স্টাফ দিয়ে সেভ করুন",
        shortHint: "Tap products (+ / − qty), pick a delivery staff, and tap Confirm.",
        shortHintBn: "পণ্য ও সংখ্যা লিখুন, ডেলিভারি স্টাফ বাছুন এবং Confirm চাপুন।",
        screenTitle: "Order Items & Staff",
        mockTop: [
          { label: "20L Local Jar", value: "× 2", color: "bg-blue-600" },
          { label: "Staff", value: "Joy da", color: "bg-indigo-600" },
        ],
        mockButtons: [
          { label: "Confirm & Dispatch", color: "bg-emerald-600", target: true },
        ],
        resultText: "Shows immediately on that date & inside the staff's phone!",
        resultTextBn: "সাথে সাথে সেই তারিখে ও স্টাফের ফোনে চলে যাবে।",
      },
      {
        stepTitle: "4. Find Paid or Due Orders",
        stepTitleBn: "বাকি বা শোধ অর্ডার খুঁজুন",
        shortHint: "Tap a filter pill (Due / Paid / Done / One-Time) or search name.",
        shortHintBn: "Due, Paid, Delivered বা One-Time ফিল্টার চাপুন।",
        screenTitle: "Orders Filters",
        mockButtons: [
          { label: "All", color: "bg-slate-400" },
          { label: "Due", color: "bg-rose-500", target: true },
          { label: "Paid", color: "bg-emerald-500" },
          { label: "One-Time", color: "bg-amber-500" },
        ],
      },
      {
        stepTitle: "5. Edit Mistake or Return Items",
        stepTitleBn: "ভুল ঠিক করুন বা মাল ফেরত নিন",
        shortHint: "Tap 'Edit' to change qty/staff/Paid-Unpaid, or 'Return' for returned bottles.",
        shortHintBn: "ভুল হলে Edit, কিছু মাল ফেরত এলে Return বাটনে চাপুন।",
        screenTitle: "Delivered Order Card",
        mockButtons: [
          { label: "Edit", color: "bg-amber-500" },
          { label: "Return", color: "bg-emerald-600", target: true },
        ],
        resultText: "Stock, customer balance & sales update automatically!",
        resultTextBn: "স্টক, বাকি ও বিক্রির হিসাব নিজেই ঠিক হয়ে যাবে।",
      },
    ],
  },
  "/customers": {
    title: "Customers & Khata",
    titleBn: "কাস্টমার ও খাতা",
    gradient: "from-emerald-500 via-teal-500 to-cyan-600",
    icon: Users,
    slides: [
      {
        stepTitle: "See All Pending Dues",
        stepTitleBn: "সব বাকি একসাথে দেখুন",
        shortHint: "Tap 'Due Only' to see regular + one-time dues.",
        shortHintBn: "Due Only চাপুন — সব বাকি উপরে চলে আসবে।",
        screenTitle: "Customers Page",
        mockButtons: [
          { label: "All", color: "bg-slate-400" },
          { label: "Due Only", color: "bg-rose-500", target: true },
        ],
      },
      {
        stepTitle: "Take Money (Collect ₹)",
        stepTitleBn: "বাকি টাকা জমা নিন",
        shortHint: "Tap green 'Collect ₹' on card and save.",
        shortHintBn: "সবুজ Collect ₹ বাটনে চাপ দিয়ে টাকা জমা নিন।",
        screenTitle: "Customer Card",
        mockButtons: [
          { label: "Call", color: "bg-sky-500" },
          { label: "Collect ₹", color: "bg-emerald-600", target: true },
          { label: "Jars", color: "bg-amber-500" },
        ],
        resultText: "Marks linked Order as PAID everywhere!",
        resultTextBn: "Orders ও Staff পেজেও PAID হয়ে যাবে।",
      },
      {
        stepTitle: "Add or Edit Customer Jars",
        stepTitleBn: "কাস্টমারের জার যোগ বা ঠিক করুন",
        shortHint: "Tap orange 'Jars' on card or inside Khata.",
        shortHintBn: "কমলা Jars বাটনে চাপ দিয়ে জার সংখ্যা লিখুন।",
        screenTitle: "Customer Card / Khata",
        mockButtons: [
          { label: "Collect ₹", color: "bg-emerald-500" },
          { label: "Jars", color: "bg-amber-500", target: true },
          { label: "Order", color: "bg-sky-500" },
        ],
        resultText: "Saved in Customer's Jar History ledger.",
        resultTextBn: "খাতার জার ইতিহাসে সেভ থাকবে।",
      },
      {
        stepTitle: "Add Old Due (Before App)",
        stepTitleBn: "আগের বাকি যোগ করুন",
        shortHint: "Open Khata → tap red '+ Prev. Due'.",
        shortHintBn: "খাতা খুলে লাল + Prev. Due বাটনে চাপুন।",
        screenTitle: "Inside Customer Khata",
        mockTop: [{ label: "Pending Due", value: "₹1,000", color: "bg-rose-500" }],
        mockButtons: [{ label: "+ Prev. Due", color: "bg-rose-600", target: true }],
        resultText: "Creates OPEN- bill + saved in Audit Log.",
        resultTextBn: "OPEN- বিল ও অডিট লগে সেভ হবে।",
      },
      {
        stepTitle: "₹150 Jar Security Deposit",
        stepTitleBn: "₹150 জারের জামানত রাখুন বা ফেরত দিন",
        shortHint: "Open Khata → tap '+ / − Deposit' on orange box.",
        shortHintBn: "কমলা বক্সে + / − Deposit চাপুন (এটি বিলের বাইরে)।",
        screenTitle: "Inside Customer Khata",
        mockTop: [{ label: "Security Deposit", value: "₹150", color: "bg-amber-500" }],
        mockButtons: [{ label: "+ / − Deposit", color: "bg-orange-600", target: true }],
      },
    ],
  },
  "/inventory": {
    title: "Stock & Empty Jars",
    titleBn: "স্টক ও খালি জার",
    gradient: "from-amber-500 via-orange-500 to-sky-600",
    icon: Boxes,
    slides: [
      {
        stepTitle: "20ltr Local Jar Has 3 Counts",
        stepTitleBn: "20ltr local jar-এর ৩টি হিসাব",
        shortHint: "Filled = ready to sell. Empty = waiting to refill.",
        shortHintBn: "Filled = বিক্রির জন্য ভর্তি। Empty = রিফিলের অপেক্ষায় খালি।",
        screenTitle: "20ltr local jar Card",
        mockTop: [
          { label: "FILLED (ভর্তি)", value: "35", color: "bg-blue-600" },
          { label: "EMPTY (খালি)", value: "4", color: "bg-amber-500" },
          { label: "CUSTOMERS", value: "58", color: "bg-emerald-600" },
        ],
        mockButtons: [{ label: "Refill Jars (Empty → Filled)", color: "bg-indigo-600", target: true }],
      },
      {
        stepTitle: "Refill Empty → Filled + Vendor",
        stepTitleBn: "খালি → ভর্তি রিফিল (ভেন্ডর সহ)",
        shortHint: "Pick how many jars + choose Vendor/Plant.",
        shortHintBn: "কয়টি ভরলেন লিখুন ও ভেন্ডর বেছে নিন।",
        screenTitle: "Refill Jars Popup",
        mockButtons: [
          { label: "Vendor: Trisna", color: "bg-indigo-600", target: true },
          { label: "Confirm Refill", color: "bg-emerald-600" },
        ],
        resultText: "Updates Filled, Staff Salary & Vendor Khata!",
        resultTextBn: "ভর্তি স্টক, স্টাফ বেতন ও ভেন্ডর খাতা একসাথে আপডেট হয়।",
      },
      {
        stepTitle: "Add Stock Manually",
        stepTitleBn: "হাতে স্টক যোগ বা বাদ দিন",
        shortHint: "Tap '+ Add Stock', pick Filled, Empty or Customers.",
        shortHintBn: "+ Add Stock চেপে কোন স্টক বাড়াবেন তা বাছুন।",
        screenTitle: "Add Stock Popup",
        mockButtons: [
          { label: "Filled", color: "bg-blue-600" },
          { label: "Empty", color: "bg-amber-500", target: true },
          { label: "Customers", color: "bg-emerald-600" },
        ],
      },
    ],
  },
  "/jars": {
    title: "Jar Tracking",
    titleBn: "জার হিসাব",
    gradient: "from-cyan-500 to-blue-600",
    icon: RotateCcw,
    slides: [
      {
        stepTitle: "See Who Has Jars",
        stepTitleBn: "কার বাড়িতে কত জার দেখুন",
        shortHint: "First tab shows all customers holding jars.",
        shortHintBn: "প্রথম ট্যাবে কাস্টমারের কাছে থাকা জার দেখাবে।",
        screenTitle: "Jar Tracking Tabs",
        mockButtons: [
          { label: "Customers", color: "bg-sky-600", target: true },
          { label: "Store Stock", color: "bg-slate-400" },
          { label: "History", color: "bg-slate-400" },
        ],
      },
      {
        stepTitle: "Add Old Jars Manually",
        stepTitleBn: "আগের জার হাতে যোগ করুন",
        shortHint: "Tap orange '+ Add Prev. Jars', pick customer & count.",
        shortHintBn: "+ Add Prev. Jars চাপুন → কাস্টমার ও সংখ্যা দিন।",
        screenTitle: "Customers Tab",
        mockButtons: [{ label: "+ Add Prev. Jars", color: "bg-amber-500", target: true }],
        resultText: "Does NOT cut from store inventory.",
        resultTextBn: "দোকানের স্টক থেকে কমবে না।",
      },
    ],
  },
  "/staff": {
    title: "Staff, Delivery & Payroll",
    titleBn: "স্টাফ, ডেলিভারি ও বেতন",
    gradient: "from-blue-600 to-indigo-600",
    icon: UserCheck,
    slides: [
      {
        stepTitle: "This Page Has 3 Tabs at the Top",
        stepTitleBn: "এই পেজে উপরে ৩টি ট্যাব আছে",
        shortHint: "Deliveries • Staff Accounts • Work & Payroll — everything is right here!",
        shortHintBn: "ডেলিভারি, স্টাফ তালিকা এবং কাজ ও বেতন — সব এক জায়গায়।",
        screenTitle: "Staff Page Tabs",
        mockButtons: [
          { label: "Deliveries & Stops", color: "bg-sky-600", target: true },
          { label: "Staff Accounts", color: "bg-slate-400" },
          { label: "Work & Payroll", color: "bg-purple-600" },
        ],
      },
      {
        stepTitle: "Tab 1: Assign Orders to Staff",
        stepTitleBn: "ট্যাব ১: স্টাফকে অর্ডার দিন",
        shortHint: "On 'Deliveries & Stops', tap 'Assign & Deliver' on unassigned orders.",
        shortHintBn: "উপরে থাকা অর্ডারে Assign & Deliver চেপে স্টাফ বাছুন।",
        screenTitle: "Deliveries & Stops Tab",
        mockButtons: [
          { label: "Deliveries & Stops", color: "bg-sky-600" },
          { label: "Assign & Deliver", color: "bg-emerald-600", target: true },
        ],
      },
      {
        stepTitle: "Tab 1: Return Empty Jars",
        stepTitleBn: "ট্যাব ১: খালি জার গোডাউনে জমা নিন",
        shortHint: "Tap yellow 'Return' on any staff card when jars come back.",
        shortHintBn: "স্টাফ কার্ডের হলুদ Return বাটনে চাপুন।",
        screenTitle: "Staff Delivery Card",
        mockButtons: [{ label: "Return", color: "bg-amber-500", target: true }],
        resultText: "Goes straight into EMPTY (খালি) stock until refilled.",
        resultTextBn: "রিফিল না করা পর্যন্ত EMPTY (খালি) স্টকে থাকবে।",
      },
      {
        stepTitle: "Tab 2: Add Staff & PIN Access",
        stepTitleBn: "ট্যাব ২: নতুন স্টাফ ও পিন তৈরি করুন",
        shortHint: "Open 'Staff Accounts' → tap '+ Add Staff'. Type 1 letter to see old names.",
        shortHintBn: "Staff Accounts খুলে + Add Staff চাপুন। ১ অক্ষর লিখলেই আগের নাম দেখাবে।",
        screenTitle: "Staff Accounts Tab",
        mockButtons: [
          { label: "Staff Accounts", color: "bg-sky-600" },
          { label: "+ Add Staff", color: "bg-emerald-600", target: true },
        ],
      },
      {
        stepTitle: "Tab 3: Work, Advance & Salary",
        stepTitleBn: "ট্যাব ৩: কাজ, অগ্রিম ও বেতন",
        shortHint: "Open 'Work & Payroll' for Log Work, Advance (Give/Return), Khata & Pay.",
        shortHintBn: "কাজ যোগ, অগ্রিম দেওয়া/ফেরত, খাতা ও বেতন সব এখানেই।",
        screenTitle: "Work & Payroll Tab",
        mockButtons: [
          { label: "Log Work", color: "bg-sky-600" },
          { label: "Advance", color: "bg-amber-500", target: true },
          { label: "Khata", color: "bg-indigo-600" },
          { label: "Pay Staff", color: "bg-emerald-600" },
        ],
        resultText: "Open advance is auto-deducted when you pay salary!",
        resultTextBn: "বেতন দেওয়ার সময় বাকি অগ্রিম নিজেই কেটে নেবে।",
      },
    ],
  },
  "/payroll": {
    title: "Salary & Advance",
    titleBn: "বেতন ও অগ্রিম",
    gradient: "from-purple-500 to-indigo-600",
    icon: Wallet,
    slides: [
      {
        stepTitle: "Log or Edit Staff Work",
        stepTitleBn: "কাজের সংখ্যা যোগ বা ঠিক করুন",
        shortHint: "Tap 'Log Work' → enter Jar, Petty, Refill & Vendor.",
        shortHintBn: "Log Work চাপুন → সংখ্যা ও ভেন্ডর লিখুন।",
        screenTitle: "Staff Salary Card",
        mockButtons: [
          { label: "Khata", color: "bg-indigo-500" },
          { label: "Log Work", color: "bg-sky-600", target: true },
        ],
      },
      {
        stepTitle: "Give or Return Advance",
        stepTitleBn: "অগ্রিম দিন বা ফেরত নিন",
        shortHint: "Tap orange 'Advance' → choose Give or ↩ Return.",
        shortHintBn: "কমলা Advance চেপে দিন (+₹) বা ফেরত নিন (↩)।",
        screenTitle: "Advance Popup",
        mockButtons: [
          { label: "+ Give Advance", color: "bg-amber-500" },
          { label: "↩ Return Advance", color: "bg-emerald-600", target: true },
        ],
        resultText: "Shows cleanly in Staff Khata & Payment Ledger.",
        resultTextBn: "স্টাফের খাতা ও পেমেন্ট লেজারে সেভ থাকবে।",
      },
      {
        stepTitle: "Pay Final Salary",
        stepTitleBn: "বেতন দিন (অগ্রিম নিজেই কাটবে)",
        shortHint: "Tap green 'Pay Staff'. Open advance auto-deducts!",
        shortHintBn: "Pay Staff চাপুন — বাকি অগ্রিম নিজেই কেটে নেবে।",
        screenTitle: "Staff Salary Card",
        mockButtons: [{ label: "Pay Staff", color: "bg-emerald-600", target: true }],
      },
    ],
  },
  "/suppliers": {
    title: "Vendors & Buying",
    titleBn: "ভেন্ডর ও মাল",
    gradient: "from-cyan-500 to-blue-600",
    icon: Building2,
    slides: [
      {
        stepTitle: "See Bought, Paid, Due & Fill-ups",
        stepTitleBn: "কেনা, বাকি ও রিফিল সংখ্যা দেখুন",
        shortHint: "Every vendor card shows full summary + fill-up count.",
        shortHintBn: "কার্ডেই কেনা, পরিশোধ, বাকি ও রিফিল সংখ্যা আছে।",
        screenTitle: "Vendor Card",
        mockTop: [
          { label: "Bought", value: "₹5,000", color: "bg-sky-500" },
          { label: "Due", value: "₹1,000", color: "bg-rose-500" },
          { label: "Fill-ups", value: "12", color: "bg-indigo-600" },
        ],
        mockButtons: [
          { label: "Pay", color: "bg-sky-600", target: true },
          { label: "New PO", color: "bg-emerald-600" },
          { label: "Audit", color: "bg-slate-600" },
        ],
      },
      {
        stepTitle: "Fix or Undo Wrong Jar Fill-up",
        stepTitleBn: "ভুল রিফিল এডিট বা বাতিল করুন",
        shortHint: "Tap 'Audit' → Pencil (Edit) or Red Trash (Revert).",
        shortHintBn: "Audit খুলে পেন্সিল (এডিট) বা লাল ডিলিট (বাতিল) চাপুন।",
        screenTitle: "Vendor Khata (Audit)",
        mockButtons: [
          { label: "✎ Edit", color: "bg-indigo-600" },
          { label: "🗑 Revert", color: "bg-rose-600", target: true },
        ],
        resultText: "Reverts stock, work log & saves Audit Log!",
        resultTextBn: "স্টক, কাজের সংখ্যা ও অডিট লগ ঠিক হয়ে যাবে।",
      },
    ],
  },
  "/purchases": {
    title: "Buy Stock (PO)",
    titleBn: "মাল কেনা",
    gradient: "from-blue-500 to-indigo-600",
    icon: ShoppingBag,
    slides: [
      {
        stepTitle: "Add Products & Mark Paid",
        stepTitleBn: "মাল কিনুন ও Paid টিক দিন",
        shortHint: "Tap '+ Add Product'. Tick 'Paid Now' if paid today.",
        shortHintBn: "পণ্য যোগ করুন। আজ টাকা দিলে Paid Now টিক দিন।",
        screenTitle: "Create Purchase",
        mockButtons: [
          { label: "+ Add Product", color: "bg-sky-600" },
          { label: "✓ Paid Now", color: "bg-emerald-600", target: true },
        ],
      },
    ],
  },
  "/sales": {
    title: "Money & Sales",
    titleBn: "আয় ও বিক্রি",
    gradient: "from-emerald-500 to-teal-600",
    icon: TrendingUp,
    slides: [
      {
        stepTitle: "Check Any Day's Profit & Due",
        stepTitleBn: "যেকোনো দিনের আয়-ব্যয় দেখুন",
        shortHint: "Pick a date to see sold, collected, due & bought.",
        shortHintBn: "তারিখ বাছুন → বিক্রি, আদায় ও খরচ একসাথে দেখুন।",
        screenTitle: "Sales Report",
        mockButtons: [{ label: "Date Filter", color: "bg-sky-600", target: true }],
      },
    ],
  },
  "/expenses": {
    title: "Expenses",
    titleBn: "খরচ",
    gradient: "from-rose-500 to-orange-500",
    icon: FileSpreadsheet,
    slides: [
      {
        stepTitle: "Write Daily Spending",
        stepTitleBn: "প্রতিদিনের খরচ লিখুন",
        shortHint: "Tap '+ Add Expense' for fuel, repair, tea or rent.",
        shortHintBn: "তেল, মেরামত, চা বা ভাড়া লিখতে + Add Expense চাপুন।",
        screenTitle: "Expenses Page",
        mockButtons: [{ label: "+ Add Expense", color: "bg-rose-600", target: true }],
      },
    ],
  },
  "/audit-logs": {
    title: "Audit History",
    titleBn: "অডিট লগ",
    gradient: "from-slate-600 to-slate-800",
    icon: ShieldAlert,
    slides: [
      {
        stepTitle: "See Who Changed What",
        stepTitleBn: "কে কী পরিবর্তন করেছে দেখুন",
        shortHint: "Every edit, revert & opening due is saved here.",
        shortHintBn: "সব এডিট, বাতিল ও আগের বাকির হিসাব এখানে থাকে।",
        screenTitle: "Audit Trail",
        mockButtons: [{ label: "Search Log", color: "bg-sky-600", target: true }],
      },
    ],
  },
  "/settings": {
    title: "Settings",
    titleBn: "সেটিংস",
    gradient: "from-blue-500 to-cyan-600",
    icon: Settings,
    slides: [
      {
        stepTitle: "Update Business Name & Logo",
        stepTitleBn: "দোকানের নাম ও লোগো বদলান",
        shortHint: "Edit details and tap 'Save'.",
        shortHintBn: "তথ্য ঠিক করে Save বাটনে চাপুন।",
        screenTitle: "Business Settings",
        mockButtons: [{ label: "Save Changes", color: "bg-emerald-600", target: true }],
      },
    ],
  },
};

const STAFF_TAB_HELP: Record<"deliveries" | "customers" | "salary", PageHelpConfig> = {
  deliveries: {
    title: "My Deliveries",
    titleBn: "আমার ডেলিভারি",
    gradient: "from-sky-500 via-blue-600 to-indigo-600",
    icon: Truck,
    slides: [
      {
        stepTitle: "Check Old Due Before Delivering",
        stepTitleBn: "ডেলিভারির আগে আগের বাকি দেখুন",
        shortHint: "Red box = Old Due. Blue box = Today's Bill.",
        shortHintBn: "লাল বক্স = আগের বাকি। নীল বক্স = আজকের বিল।",
        screenTitle: "Delivery Card",
        mockTop: [
          { label: "Prev. Due", value: "₹200", color: "bg-rose-500" },
          { label: "This Order", value: "₹70", color: "bg-blue-600" },
        ],
        mockButtons: [{ label: "Mark Delivered", color: "bg-emerald-600", target: true }],
      },
      {
        stepTitle: "Refill Empty Jars + Vendor",
        stepTitleBn: "খালি জার রিফিল করুন (ভেন্ডর সহ)",
        shortHint: "Tap 'Refill Jars', pick count & Vendor/Plant.",
        shortHintBn: "Refill Jars চেপে সংখ্যা ও ভেন্ডর বাছুন।",
        screenTitle: "Deliveries Top",
        mockButtons: [{ label: "Refill Jars", color: "bg-indigo-600", target: true }],
        resultText: "Auto-adds to your Salary & Vendor Khata!",
        resultTextBn: "বেতন ও ভেন্ডর খাতায় নিজেই যোগ হবে।",
      },
    ],
  },
  customers: {
    title: "Customers",
    titleBn: "কাস্টমার তালিকা",
    gradient: "from-emerald-500 to-teal-600",
    icon: Users,
    slides: [
      {
        stepTitle: "View Khata, Collect Due or Jar",
        stepTitleBn: "খাতা দেখুন, বাকি বা খালি জার নিন",
        shortHint: "Use the 3 buttons on any customer card.",
        shortHintBn: "কার্ডের ৩টি বাটন ব্যবহার করুন।",
        screenTitle: "Customer Card",
        mockButtons: [
          { label: "Khata", color: "bg-sky-500" },
          { label: "Collect Due", color: "bg-emerald-600", target: true },
          { label: "Collect Jar", color: "bg-amber-500" },
        ],
        resultText: "Collected jars go to EMPTY (খালি) stock.",
        resultTextBn: "সংগ্রহ করা জার EMPTY (খালি) স্টকে যায়।",
      },
    ],
  },
  salary: {
    title: "My Salary & Work",
    titleBn: "আমার বেতন ও কাজ",
    gradient: "from-purple-500 to-indigo-600",
    icon: Wallet,
    slides: [
      {
        stepTitle: "Tap 1 of the 3 Colored Buttons",
        stepTitleBn: "৩টি রঙিন বাটন থেকে যেটি করলেন চাপুন",
        shortHint: "Blue = Jar Del. • Orange = Petty • Green = Refilling.",
        shortHintBn: "নীল = জার • কমলা = পেটি • সবুজ = রিফিলিং।",
        screenTitle: "Salary Tab Top",
        mockButtons: [
          { label: "Jar Delivery", color: "bg-sky-600", target: true },
          { label: "Petty Delivery", color: "bg-amber-500" },
          { label: "Refilling", color: "bg-emerald-600" },
        ],
        resultText: "Counts & money show right below in your Ledger.",
        resultTextBn: "নিচের খাতায় সাথে সাথে হিসাব দেখা যাবে।",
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
  const [slideIdx, setSlideIdx] = React.useState(0);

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
  const slides = config.slides;
  const current = slides[Math.min(slideIdx, slides.length - 1)];

  const openModal = () => {
    setSlideIdx(0);
    setIsOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={openModal}
        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shadow-sm active:scale-95 transition-all cursor-pointer shrink-0"
        title="Visual step-by-step help (সাহায্য)"
        aria-label="Page Help"
      >
        <HelpCircle className="h-3.5 w-3.5 stroke-[2.5]" />
        <span className="hidden xs:inline">Help</span>
      </button>

      <Dialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title={`${config.title} (${config.titleBn})`}
        description={`Step ${slideIdx + 1} of ${slides.length} • ছবি দেখে সহজে শিখুন`}
      >
        <div className="space-y-3.5">
          {/* Step Headline */}
          <div className={`rounded-2xl bg-gradient-to-r ${config.gradient} text-white p-3.5 shadow-sm flex items-center gap-3`}>
            <div className="h-10 w-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <HeaderIcon className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-black leading-tight">{current.stepTitle}</p>
              <p className="text-xs text-amber-100 font-bold mt-0.5 leading-tight">
                {current.stepTitleBn}
              </p>
            </div>
          </div>

          {/* Visual Mini Phone-Screen Mockup with Pulsing Tap Pointer */}
          <div className="rounded-3xl border-4 border-slate-800 dark:border-slate-600 bg-slate-100 dark:bg-slate-950 p-3 shadow-inner space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                📱 {current.screenTitle}
              </span>
              <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            {current.mockCalendar && (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-black text-slate-800 dark:text-slate-100">
                  <span>‹</span>
                  <span>{current.mockCalendar.month}</span>
                  <span>›</span>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
                    <span key={i} className="text-[9px] font-bold text-slate-400">
                      {d}
                    </span>
                  ))}
                  {current.mockCalendar.days.map((day) => (
                    <div
                      key={day.num}
                      className={`relative h-9 rounded-lg flex flex-col items-center justify-center text-xs font-black ${
                        day.target
                          ? "bg-sky-600 text-white ring-4 ring-amber-400 animate-pulse shadow-md"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      <span>{day.num}</span>
                      {day.hasOrders && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full mt-0.5 ${
                            day.target ? "bg-amber-300" : "bg-sky-500"
                          }`}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {current.mockTop && (
              <div
                className={`grid gap-1.5 ${
                  current.mockTop.length === 1
                    ? "grid-cols-1"
                    : current.mockTop.length === 2
                    ? "grid-cols-2"
                    : "grid-cols-3"
                }`}
              >
                {current.mockTop.map((box) => (
                  <div
                    key={box.label}
                    className={`${box.color} text-white rounded-xl p-2 text-center shadow-xs`}
                  >
                    <span className="text-[9px] font-black uppercase opacity-90 block truncate">
                      {box.label}
                    </span>
                    <span className="text-base font-black tabular-nums block">
                      {box.value}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 py-2 px-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
              {current.mockButtons.map((btn) => (
                <div key={btn.label} className="relative">
                  <div
                    className={`${btn.color} text-white px-3 py-2 rounded-xl text-xs font-black shadow-sm whitespace-nowrap ${
                      btn.target ? "ring-4 ring-amber-400 animate-pulse scale-105" : "opacity-65"
                    }`}
                  >
                    {btn.label}
                  </div>
                  {btn.target && (
                    <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-black bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded-full shadow-md">
                      👆 Tap here
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Extra space for pointer pill */}
            <div className="pt-2 text-center space-y-0.5">
              <p className="text-sm font-black text-slate-900 dark:text-white leading-snug">
                {current.shortHint}
              </p>
              <p className="text-xs font-bold text-sky-700 dark:text-sky-300 leading-snug">
                {current.shortHintBn}
              </p>
            </div>
          </div>

          {/* Result Badge */}
          {current.resultText && (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 flex items-start gap-2 text-xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-emerald-900 dark:text-emerald-200 block">
                  {current.resultText}
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-300 block">
                  {current.resultTextBn}
                </span>
              </div>
            </div>
          )}

          {/* Slide Navigation: Back | Dots | Next / Got It */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={slideIdx === 0}
              onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
              className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>

            <div className="flex items-center gap-1.5">
              {slides.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSlideIdx(i)}
                  className={`h-2.5 rounded-full transition-all cursor-pointer ${
                    i === slideIdx ? "w-6 bg-sky-600" : "w-2.5 bg-slate-300 dark:bg-slate-600"
                  }`}
                  aria-label={`Slide ${i + 1}`}
                />
              ))}
            </div>

            {slideIdx < slides.length - 1 ? (
              <button
                type="button"
                onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                className="h-10 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer shadow-xs"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="h-10 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-xs font-black cursor-pointer shadow-xs"
              >
                Done ✓
              </button>
            )}
          </div>

          {!staffSection && (
            <div className="text-center pt-0.5">
              <Link
                href="/guide"
                onClick={() => setIsOpen(false)}
                className="inline-flex items-center gap-1 text-[11px] font-black text-sky-700 dark:text-sky-300 hover:underline"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Open Full App Guide (/guide)</span>
              </Link>
            </div>
          )}
        </div>
      </Dialog>
    </>
  );
}
