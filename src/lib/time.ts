const MANILA_TZ = "Asia/Manila";

/**
 * Formats a Date into YYYY-MM-DD in Asia/Manila (UTC+8).
 */
export function getManilaDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MANILA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date into YYYYMMDD in Asia/Manila (UTC+8) for TXN reference codes.
 */
export function getManilaCompactDate(date: Date = new Date()): string {
  return getManilaDateString(date).replaceAll("-", "");
}

/**
 * Returns a Date shifted by `days` from now, formatted as YYYY-MM-DD in Manila time.
 */
export function getManilaDateOffset(days: number, from: Date = new Date()): string {
  const shifted = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
  return getManilaDateString(shifted);
}

/**
 * Returns UTC Date boundaries for a given Manila calendar date (YYYY-MM-DD).
 */
export function getManilaDayRange(ymd: string): { start: Date; end: Date } {
  const start = new Date(`${ymd}T00:00:00.000+08:00`);
  const end = new Date(`${ymd}T23:59:59.999+08:00`);
  return { start, end };
}

/**
 * Signed integer days from `fromYmd` to `toYmd` (positive means `toYmd` is in the future).
 */
export function daysBetweenDates(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split("-").map(Number);
  const [ty, tm, td] = toYmd.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

/**
 * Formats an ISO timestamp in readable Manila date/time.
 */
export function formatManilaDateTime(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: MANILA_TZ,
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
