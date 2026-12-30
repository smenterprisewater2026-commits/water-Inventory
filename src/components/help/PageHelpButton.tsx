"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { HelpCircle } from "lucide-react";
import { LiveSpotlightTour, SpotlightStep } from "@/components/help/LiveSpotlightTour";

const ADMIN_TOURS: Record<string, SpotlightStep[]> = {
  "/staff": [
    {
      selector: '[data-tour="staff-tab-deliveries"]',
      title: "1. Deliveries & Stops Tab",
      titleBn: "ডেলিভারি ও স্টপ ট্যাব",
      hint: "See today's orders, assign staff, and return collected empty jars to godown.",
      hintBn: "আজকের অর্ডার দেখুন, স্টাফ দিন এবং খালি জার গোডাউনে জমা নিন।",
    },
    {
      selector: '[data-tour="staff-tab-directory"]',
      title: "2. Staff Accounts Tab",
      titleBn: "স্টাফ তালিকা ও পিন ট্যাব",
      hint: "Add new delivery staff, change PIN, or turn accounts on/off.",
      hintBn: "নতুন স্টাফ যোগ করুন, পিন বদলান বা অ্যাকাউন্ট চালু/বন্ধ করুন।",
    },
    {
      selector: '[data-tour="staff-tab-payroll"]',
      title: "3. Work & Payroll Tab",
      titleBn: "কাজ ও বেতন ট্যাব",
      hint: "Log work (+ vendor), give or return advance, view khata, and pay salary.",
      hintBn: "কাজ যোগ করুন, অগ্রিম দিন/ফেরত নিন, খাতা দেখুন ও বেতন দিন।",
    },
  ],
  "/orders": [],
  "/customers": [],
  "/inventory": [],
  "/jars": [],
  "/payroll": [],
  "/suppliers": [],
  "/purchases": [],
  "/sales": [],
  "/expenses": [],
  "/audit-logs": [],
  "/settings": [],
};

const STAFF_PORTAL_TOURS: Record<"deliveries" | "customers" | "salary", SpotlightStep[]> = {
  deliveries: [
    {
      selector: '[data-tour="sp-jar-delivery"]',
      title: "Jar Delivery Count",
      titleBn: "জার ডেলিভারি সংখ্যা",
      hint: "Tap here to enter how many jar deliveries you did (number only).",
      hintBn: "কয়টি জার ডেলিভারি করেছেন এখানে শুধু সংখ্যা লিখুন।",
    },
    {
      selector: '[data-tour="sp-petty-delivery"]',
      title: "Petty Delivery Count",
      titleBn: "পেটি ডেলিভারি সংখ্যা",
      hint: "Tap here to enter how many petty deliveries you did (number only).",
      hintBn: "কয়টি পেটি ডেলিভারি করেছেন এখানে শুধু সংখ্যা লিখুন।",
    },
    {
      selector: '[data-tour="sp-refill-jars"]',
      title: "Refill Empty Jars (+ Vendor)",
      titleBn: "খালি জার রিফিল (ভেন্ডর সহ)",
      hint: "Move Empty → Filled stock, pick vendor, and auto-add to your salary.",
      hintBn: "খালি থেকে ভর্তি করুন, ভেন্ডর বাছুন — বেতনেও যোগ হবে।",
    },
    {
      selector: '[data-tour="sp-nav-customers"]',
      title: "Customers Tab",
      titleBn: "কাস্টমার ট্যাব",
      hint: "Show customer khata, collect pending due, or collect empty jars.",
      hintBn: "কাস্টমারের খাতা দেখুন, বাকি টাকা নিন বা খালি জার সংগ্রহ করুন।",
    },
    {
      selector: '[data-tour="sp-nav-salary"]',
      title: "Salary & Ledger Tab",
      titleBn: "বেতন ও খাতা ট্যাব",
      hint: "Check your daily work, advances, and full salary ledger.",
      hintBn: "প্রতিদিনের কাজ, অগ্রিম ও পুরো বেতনের হিসাব দেখুন।",
    },
  ],
  customers: [
    {
      selector: '[data-tour="sp-nav-deliveries"]',
      title: "Back to Deliveries",
      titleBn: "ডেলিভারি পেজে ফিরুন",
      hint: "Tap here to return to your assigned delivery orders.",
      hintBn: "আজকের অর্ডার দেখতে এখানে চাপুন।",
    },
    {
      selector: '[data-tour="sp-nav-salary"]',
      title: "My Salary Tab",
      titleBn: "আমার বেতন ট্যাব",
      hint: "Check your earned counts, advances, and salary ledger.",
      hintBn: "আপনার কাজ, অগ্রিম ও বেতনের খাতা দেখুন।",
    },
  ],
  salary: [
    {
      selector: '[data-tour="sp-nav-deliveries"]',
      title: "Deliveries Tab",
      titleBn: "ডেলিভারি ট্যাব",
      hint: "See today's orders and mark deliveries done.",
      hintBn: "আজকের অর্ডার দেখুন ও ডেলিভারি সম্পূর্ণ করুন।",
    },
    {
      selector: '[data-tour="sp-nav-customers"]',
      title: "Customers Tab",
      titleBn: "কাস্টমার ট্যাব",
      hint: "View customer khata, collect due, or collect empty jars.",
      hintBn: "খাতা দেখুন, বাকি নিন বা খালি জার সংগ্রহ করুন।",
    },
  ],
};

/**
 * Global Help button that launches a REAL Live Screen Spotlight Tour directly
 * over the actual buttons/tabs on the user's screen (no fake mockups).
 * Hidden on Home Dashboard (/dashboard) and /guide.
 */
export function PageHelpButton({
  staffSection,
}: {
  staffSection?: "deliveries" | "customers" | "salary";
}) {
  const pathname = usePathname();
  const [isTourOpen, setIsTourOpen] = React.useState(false);

  if (!staffSection && (pathname === "/dashboard" || pathname === "/guide")) {
    return null;
  }

  let steps: SpotlightStep[] = [];
  if (staffSection) {
    steps = STAFF_PORTAL_TOURS[staffSection] || [];
  } else {
    const matchKey = Object.keys(ADMIN_TOURS).find(
      (k) => pathname === k || pathname.startsWith(`${k}/`)
    );
    steps = matchKey ? ADMIN_TOURS[matchKey] : [];
  }

  return (
    <>
      <button
        type="button"
        data-tour-ignore="true"
        onClick={() => setIsTourOpen(true)}
        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] shadow-sm active:scale-95 transition-all cursor-pointer shrink-0"
        title="Show me where to tap on this page (সাহায্য)"
        aria-label="Page Help"
      >
        <HelpCircle className="h-3.5 w-3.5 stroke-[2.5]" />
        <span className="hidden xs:inline">Help</span>
      </button>

      <LiveSpotlightTour
        isOpen={isTourOpen}
        steps={steps}
        onClose={() => setIsTourOpen(false)}
      />
    </>
  );
}
