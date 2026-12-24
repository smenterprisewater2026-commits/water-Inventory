/**
 * Indian Standard Time (IST / Asia/Kolkata, UTC+05:30) helpers.
 * Ensures "Today", delivery times, and timestamps are always shown in IST
 * regardless of server (Vercel UTC) or browser timezone.
 */

export const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Returns YYYY-MM-DD for the given Date (default: now) in IST.
 */
export function getISTDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Returns formatted 12-hour IST time like "02:45 pm".
 */
export function formatISTTime(value?: string | Date | null): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Returns formatted IST date & time like "25 Dec, 02:45 am".
 */
export function formatISTDateTime(value?: string | Date | null): string {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    timeZone: IST_TIMEZONE,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}
