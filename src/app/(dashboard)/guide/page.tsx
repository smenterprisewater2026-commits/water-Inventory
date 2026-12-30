"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookOpen,
  LayoutDashboard,
  Truck,
  Users,
  Droplets,
  UserCheck,
  Building2,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  HelpCircle,
} from "lucide-react";

interface GuideChapter {
  id: string;
  title: string;
  titleBn: string;
  href: string;
  openLabel: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  summaryBn: string;
  steps: Array<{
    en: string;
    bn: string;
  }>;
  tip?: { en: string; bn: string };
}

const CHAPTERS: GuideChapter[] = [
  {
    id: "home",
    title: "1. Home",
    titleBn: "হোম ড্যাশবোর্ড",
    href: "/dashboard",
    openLabel: "Open Home (হোম খুলুন)",
    gradient: "from-sky-500 to-blue-600",
    icon: LayoutDashboard,
    summary: "Quick overview of today's sales, deliveries, pending dues, and stock.",
    summaryBn: "আজকের বিক্রি, ডেলিভারি, বাকি টাকা ও স্টক এক নজরে দেখুন।",
    steps: [
      {
        en: "Use the date picker at the top to check Today (IST) or any previous day.",
        bn: "উপরের তারিখ দিয়ে আজকের বা যেকোনো দিনের হিসাব দেখুন।",
      },
      {
        en: "Tap the 4 colorful quick buttons: + Order, + Customer, Stock, + Expense.",
        bn: "৪টি রঙিন বাটন দিয়ে দ্রুত অর্ডার, কাস্টমার, স্টক বা খরচ যোগ করুন।",
      },
      {
        en: "Scroll down to see today's orders and which staff member is assigned.",
        bn: "নিচে আজকের অর্ডার এবং কোন স্টাফ ডেলিভারি করবে তা দেখতে পাবেন।",
      },
    ],
  },
  {
    id: "orders",
    title: "2. Orders & One-Time",
    titleBn: "অর্ডার ও একবারের অর্ডার",
    href: "/orders",
    openLabel: "Open Orders (অর্ডার খুলুন)",
    gradient: "from-blue-600 to-indigo-600",
    icon: Truck,
    summary: "Book regular or one-time orders, assign staff, mark delivered, or handle returns.",
    summaryBn: "নিয়মিত বা একবারের অর্ডার বুক করুন, স্টাফ দিন, ডেলিভারি ও রিটার্ন করুন।",
    steps: [
      {
        en: "Tap + New Order. Pick Regular (saved customer) or One-Time (walk-in guest name & phone).",
        bn: "+ New Order চাপুন। নিয়মিত কাস্টমার অথবা একবারের (One-Time) নাম ও ফোন দিন।",
      },
      {
        en: "Select the product(s), quantity, delivery date (always IST), and staff member.",
        bn: "পণ্য, সংখ্যা, তারিখ (ভারতীয় সময়) এবং স্টাফ বেছে নিন।",
      },
      {
        en: "Use filter pills (All, Paid, Due, Delivered, One-Time) to find any order fast.",
        bn: "All, Paid, Due, Delivered, One-Time ফিল্টার দিয়ে যেকোনো অর্ডার দ্রুত খুঁজুন।",
      },
      {
        en: "If a customer returns a few bottles/jars after delivery, tap Return on that delivered card.",
        bn: "ডেলিভারির পর কিছু মাল ফেরত এলে Return বাটনে চাপুন — স্টক ও টাকা নিজেই ঠিক হবে।",
      },
    ],
    tip: {
      en: "When you collect a One-Time due from the Customers page, it automatically marks the order PAID everywhere.",
      bn: "Customers পেজ থেকে One-Time বাকি আদায় করলে Orders পেজেও তা PAID হয়ে যাবে।",
    },
  },
  {
    id: "customers",
    title: "3. Customers, Due & Jars",
    titleBn: "কাস্টমার, বাকি ও জার",
    href: "/customers",
    openLabel: "Open Customers (কাস্টমার খুলুন)",
    gradient: "from-emerald-500 to-teal-600",
    icon: Users,
    summary: "Manage customer khata, pending dues, one-time dues, security deposit, and jars at house.",
    summaryBn: "কাস্টমারের খাতা, বাকি টাকা, জামানত এবং বাড়িতে থাকা জার হিসাব রাখুন।",
    steps: [
      {
        en: "Tap + New Customer and type even 1 letter (like 'A') to see existing names and avoid duplicates.",
        bn: "নতুন কাস্টমার যোগ করার সময় একটি অক্ষর লিখলেই আগের নাম দেখাবে, যাতে ডবল এন্ট্রি না হয়।",
      },
      {
        en: "Tap Due Only to see all pending dues — including One-Time Order Dues at the top.",
        bn: "Due Only চাপলে সব বাকি দেখা যাবে — উপরে One-Time বাকি অর্ডারও থাকবে।",
      },
      {
        en: "On any card or inside Khata, tap Collect ₹ to take payment, Jars to add/edit jars at house, or + / − Deposit for ₹150 refundable security deposit.",
        bn: "কার্ড বা খাতার ভেতর থেকে Collect ₹ দিয়ে টাকা, Jars দিয়ে জার যোগ/সংশোধন, আর Deposit দিয়ে জামানত (₹150) রাখুন বা ফেরত দিন।",
      },
    ],
  },
  {
    id: "jars",
    title: "4. Empty → Filled Jars & Refill",
    titleBn: "খালি → ভর্তি জার ও রিফিল",
    href: "/inventory",
    openLabel: "Open Stock & Jars (স্টক খুলুন)",
    gradient: "from-amber-500 to-orange-500",
    icon: Droplets,
    summary: "Empty and Filled tracking applies strictly to '20ltr local jar'. Bisleri is counted as normal bottles.",
    summaryBn: "খালি ও ভর্তি হিসাব শুধু '20ltr local jar'-এর জন্য। Bisleri সাধারণ বোতলের মতো হিসাব হয়।",
    steps: [
      {
        en: "Whenever a staff member collects or returns a jar, it goes into EMPTY (খালি) stock first.",
        bn: "স্টাফ জার ফেরত আনলে বা সংগ্রহ করলে তা আগে EMPTY (খালি) স্টকে জমা হয়।",
      },
      {
        en: "When staff refill jars, tap Refill Jars (Empty → Filled), enter count, and choose the Vendor / Plant.",
        bn: "জার রিফিল হলে Refill Jars চেপে সংখ্যা লিখুন ও ভেন্ডর/প্ল্যান্ট বেছে নিন।",
      },
      {
        en: "Confirming a refill automatically updates Filled stock, adds to the Staff Daily Work Log (Refilling), and logs a Jar Fill-up count in that Vendor's Khata.",
        bn: "রিফিল সেভ করলেই ভর্তি স্টক বাড়ে, স্টাফের বেতনের রিফিলিং সংখ্যা বাড়ে এবং ভেন্ডরের খাতায় শুধু সংখ্যা যোগ হয়।",
      },
      {
        en: "To manually adjust stock, tap + Add Stock on 20ltr local jar and pick Filled, Empty, or Customers.",
        bn: "স্টক হাতে ঠিক করতে + Add Stock চেপে Filled, Empty বা Customers বেছে নিন।",
      },
    ],
  },
  {
    id: "staff",
    title: "5. Staff, Salary & Advance",
    titleBn: "স্টাফ, বেতন ও অগ্রিম",
    href: "/payroll",
    openLabel: "Open Salary & Advance (বেতন খুলুন)",
    gradient: "from-purple-500 to-indigo-600",
    icon: UserCheck,
    summary: "Track Jar Delivery, Petty Delivery, Refilling, Advances (Give & Return), and payouts.",
    summaryBn: "জার ডেলিভারি, পেটি ডেলিভারি, রিফিলিং, অগ্রিম (দেওয়া ও ফেরত) এবং বেতন হিসাব করুন।",
    steps: [
      {
        en: "Staff log their daily work (and refill vendor) in Staff Portal → Daily Work Log.",
        bn: "স্টাফরা নিজের প্রোফাইল থেকে আজকের কাজ (এবং রিফিল ভেন্ডর) জমা দেবে।",
      },
      {
        en: "Owner can also log or edit work anytime from Salary & Advance → Log Work (same vendor dropdown).",
        bn: "মালিকও Salary & Advance → Log Work থেকে কাজ ও ভেন্ডর যোগ বা ঠিক করতে পারবেন।",
      },
      {
        en: "Tap the orange Advance button to Give Advance (+₹) or switch to ↩ Return Advance when staff pays it back.",
        bn: "কমলা Advance বাটন দিয়ে অগ্রিম দিন অথবা ↩ Return Advance দিয়ে ফেরত নিন।",
      },
      {
        en: "Tap Pay Staff — any open advance is automatically deducted. View everything in Khata → Payment Ledger.",
        bn: "Pay Staff চাপলে বাকি অগ্রিম নিজেই কেটে নেবে। সব হিসাব Khata → Payment Ledger-এ থাকবে।",
      },
    ],
  },
  {
    id: "vendors",
    title: "6. Vendors & Buying",
    titleBn: "ভেন্ডর ও মাল কেনা",
    href: "/suppliers",
    openLabel: "Open Vendors (ভেন্ডর খুলুন)",
    gradient: "from-cyan-500 to-sky-600",
    icon: Building2,
    summary: "See Bought, Paid, Due, and Jar Fill-up count right on every vendor card.",
    summaryBn: "প্রতিটি ভেন্ডর কার্ডেই কেনা, পরিশোধ, বাকি এবং জার রিফিল সংখ্যা দেখুন।",
    steps: [
      {
        en: "Tap New PO on a vendor card to record stock bought. Check 'Paid Now' if already paid.",
        bn: "মাল কিনতে New PO চাপুন। সাথে সাথে টাকা দিলে 'Paid Now' টিক দিন।",
      },
      {
        en: "Tap Pay on the vendor card to clear any pending supplier due.",
        bn: "ভেন্ডরের বাকি মেটাতে কার্ডের Pay বাটনে চাপুন।",
      },
      {
        en: "Tap Audit to open the vendor khata — see Jar Fill-ups (count only), Purchase Orders, and Payments.",
        bn: "Audit বাটনে চাপলে ভেন্ডরের খাতায় জার রিফিল সংখ্যা, কেনা মাল ও পেমেন্ট দেখা যাবে।",
      },
    ],
  },
  {
    id: "mistakes",
    title: "7. Fixing Mistakes (Undo / Edit)",
    titleBn: "ভুল সংশোধন ও বাতিল",
    href: "/audit-logs",
    openLabel: "Open Audit History (অডিট লগ খুলুন)",
    gradient: "from-rose-500 to-red-600",
    icon: ShieldCheck,
    summary: "Every mistake can be safely fixed — and every edit or revert is permanently recorded.",
    summaryBn: "যেকোনো ভুল সহজেই ঠিক করা যাবে এবং প্রতিটি পরিবর্তনের হিসাব অডিট লগে সেভ থাকবে।",
    steps: [
      {
        en: "Wrong Order or Return? Open Orders → tap Edit or Return on that order.",
        bn: "ভুল অর্ডার বা ফেরত হলে Orders → Edit বা Return চাপুন।",
      },
      {
        en: "Wrong Jar Fill-up or Wrong Vendor? Open Vendors → Audit → Jar Fill-ups → tap Pencil (Edit) or Trash (Revert).",
        bn: "ভুল রিফিল বা ভুল ভেন্ডর হলে Vendors → Audit → Edit (পেন্সিল) বা Revert (ডিলিট) চাপুন।",
      },
      {
        en: "Wrong Staff Work Count? Open Salary & Advance → Khata → tap the day's entry to edit.",
        bn: "ভুল কাজের সংখ্যা হলে Salary & Advance → Khata থেকে সেই দিনের এন্ট্রি এডিট করুন।",
      },
      {
        en: "All edits and reverts are logged inside More / Advanced → Audit History.",
        bn: "সব পরিবর্তন ও বাতিলের হিসাব Audit History-তে স্থায়ীভাবে সেভ থাকে।",
      },
    ],
  },
];

const DICTIONARY = [
  { term: "PO (Purchase Order)", meaning: "Buying stock from a vendor • মাল কেনা" },
  { term: "Due", meaning: "Pending money to collect or pay • বাকি টাকা" },
  { term: "Advance", meaning: "Money given to staff before salary • অগ্রিম" },
  { term: "Security Deposit", meaning: "Refundable ₹150 jar deposit • জারের জামানত" },
  { term: "Refill", meaning: "Moving Empty → Filled 20L local jar • খালি থেকে ভর্তি" },
  { term: "One-Time Order", meaning: "Walk-in guest order without saving a customer • একবারের অর্ডার" },
  { term: "Revert", meaning: "Cancel a mistaken entry and restore stock • ভুল বাতিল" },
];

export default function GuidePage() {
  const [activeId, setActiveId] = React.useState<string>("home");
  const active = CHAPTERS.find((c) => c.id === activeId) || CHAPTERS[0];
  const ActiveIcon = active.icon;

  return (
    <div className="space-y-4 pb-8 max-w-4xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-4 sm:p-5 shadow-md">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-0.5 rounded-full">
              <BookOpen className="h-3 w-3" />
              Easy Guide • ব্যবহার সহায়িকা
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight mt-1.5">
              How to Use AquaTrack ERP
            </h1>
            <p className="text-xs sm:text-sm text-sky-100 font-medium mt-0.5">
              সহজ বাংলা ও ইংরেজিতে প্রতিটি কাজ ধাপে ধাপে শিখুন
            </p>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <HelpCircle className="h-6 w-6 text-white" />
          </div>
        </div>
      </div>

      {/* Chapter Pill Selector */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {CHAPTERS.map((ch) => {
          const Icon = ch.icon;
          const isSelected = ch.id === activeId;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => setActiveId(ch.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-black whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                isSelected
                  ? `bg-gradient-to-r ${ch.gradient} text-white shadow-sm`
                  : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{ch.title}</span>
            </button>
          );
        })}
      </div>

      {/* Active Chapter Card */}
      <div className="rounded-3xl border-2 border-sky-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-md">
        <div className={`bg-gradient-to-r ${active.gradient} text-white p-4 sm:p-5 flex items-start justify-between gap-3`}>
          <div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight">
              {active.title} — {active.titleBn}
            </h2>
            <p className="text-xs sm:text-sm text-white/95 font-semibold mt-1">
              {active.summary}
            </p>
            <p className="text-xs text-white/85 font-medium mt-0.5">
              {active.summaryBn}
            </p>
          </div>
          <div className="h-11 w-11 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
            <ActiveIcon className="h-6 w-6 text-white" />
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          {active.steps.map((st, idx) => (
            <div
              key={idx}
              className="flex items-start gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60"
            >
              <span
                className={`h-7 w-7 rounded-xl bg-gradient-to-br ${active.gradient} text-white font-black text-xs flex items-center justify-center shrink-0 mt-0.5`}
              >
                {idx + 1}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="text-sm font-black text-slate-900 dark:text-white leading-snug">
                  {st.en}
                </p>
                <p className="text-xs font-bold text-sky-700 dark:text-sky-300 leading-snug">
                  {st.bn}
                </p>
              </div>
            </div>
          ))}

          {active.tip && (
            <div className="rounded-2xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/30 p-3 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-xs space-y-0.5">
                <p className="font-black text-emerald-900 dark:text-emerald-200">
                  Tip: {active.tip.en}
                </p>
                <p className="font-bold text-emerald-800 dark:text-emerald-300">
                  {active.tip.bn}
                </p>
              </div>
            </div>
          )}

          <div className="pt-1 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5">
              {CHAPTERS.findIndex((c) => c.id === activeId) > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const i = CHAPTERS.findIndex((c) => c.id === activeId);
                    setActiveId(CHAPTERS[i - 1].id);
                  }}
                  className="h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-black text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  ← Previous
                </button>
              )}
              {CHAPTERS.findIndex((c) => c.id === activeId) < CHAPTERS.length - 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const i = CHAPTERS.findIndex((c) => c.id === activeId);
                    setActiveId(CHAPTERS[i + 1].id);
                  }}
                  className="h-10 px-3.5 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-xs font-black text-sky-700 dark:text-sky-300 cursor-pointer"
                >
                  Next →
                </button>
              )}
            </div>

            <Link
              href={active.href}
              className={`h-10 px-4 rounded-xl bg-gradient-to-r ${active.gradient} text-white text-xs font-black inline-flex items-center gap-1.5 shadow-sm`}
            >
              <span>{active.openLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Simple Word Dictionary */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
        <h3 className="text-sm font-black text-slate-900 dark:text-white">
          Simple Word Meanings (সহজ অর্থ)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {DICTIONARY.map((d) => (
            <div
              key={d.term}
              className="rounded-xl border border-sky-200/80 dark:border-slate-700 bg-sky-50/60 dark:bg-slate-800/60 p-2.5"
            >
              <span className="text-xs font-black text-sky-900 dark:text-sky-200 block">
                {d.term}
              </span>
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block mt-0.5">
                {d.meaning}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
