/**
 * Shared helpers for One-Time / Walk-In orders.
 * Uses a single hidden system customer record ("Walk-In / One-Time") so the
 * Customers directory stays clean while Orders, Calendar, Stock Deduction,
 * Unpaid tracking, and Sales Report all work out of the box.
 */

export const WALKIN_PHONE = "0000000000";
export const WALKIN_NAME = "Walk-In / One-Time";
export const WALKIN_NOTE_PREFIX = "[ONE-TIME]";

export interface ParsedWalkInInfo {
  isOneTime: boolean;
  guestName: string | null;
  guestPhone: string | null;
  cleanNotes: string;
}

export function isWalkInCustomer(customer?: {
  phone?: string | null;
  contact_name?: string | null;
  business_name?: string | null;
} | null): boolean {
  if (!customer) return false;
  if (customer.phone === WALKIN_PHONE) return true;
  const name = (customer.business_name || customer.contact_name || "").trim().toLowerCase();
  return name === WALKIN_NAME.toLowerCase();
}

export function formatWalkInNotes(input: {
  guestName: string;
  guestPhone?: string | null;
  userNotes?: string | null;
}): string {
  const parts: string[] = [input.guestName.trim() || "Walk-In Guest"];
  const cleanPhone = (input.guestPhone || "").trim();
  if (cleanPhone) {
    parts.push(`Tel:${cleanPhone}`);
  }
  const cleanNote = (input.userNotes || "").trim();
  if (cleanNote) {
    parts.push(`Note:${cleanNote}`);
  }
  return `${WALKIN_NOTE_PREFIX} ${parts.join(" | ")}`;
}

export function parseWalkInOrder(notes?: string | null): ParsedWalkInInfo {
  const raw = (notes || "").trim();
  if (!raw.startsWith(WALKIN_NOTE_PREFIX)) {
    return {
      isOneTime: false,
      guestName: null,
      guestPhone: null,
      cleanNotes: raw,
    };
  }

  const body = raw.slice(WALKIN_NOTE_PREFIX.length).trim();
  const segments = body
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);

  let guestName: string | null = null;
  let guestPhone: string | null = null;
  const extraNotes: string[] = [];

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (i === 0 && !seg.startsWith("Tel:") && !seg.startsWith("Note:")) {
      guestName = seg;
    } else if (seg.startsWith("Tel:")) {
      guestPhone = seg.slice(4).trim() || null;
    } else if (seg.startsWith("Note:")) {
      const n = seg.slice(5).trim();
      if (n) extraNotes.push(n);
    } else {
      extraNotes.push(seg);
    }
  }

  return {
    isOneTime: true,
    guestName: guestName || "Walk-In Guest",
    guestPhone,
    cleanNotes: extraNotes.join(" • "),
  };
}

export function getOrderDisplayName(order: {
  customer_name?: string | null;
  notes?: string | null;
}): string {
  const parsed = parseWalkInOrder(order.notes);
  if (parsed.isOneTime && parsed.guestName) {
    return parsed.guestName;
  }
  return order.customer_name || "Customer";
}
