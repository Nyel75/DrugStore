export function formatPeso(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  return `₱${num.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatQty(value: number): string {
  return value.toLocaleString("en-PH");
}

export type ExpiryBucket = "EXPIRED" | "30D" | "60D" | "90D" | "VALID";

export function classifyExpiryDays(daysRemaining: number): ExpiryBucket {
  if (daysRemaining <= 0) return "EXPIRED";
  if (daysRemaining <= 30) return "30D";
  if (daysRemaining <= 60) return "60D";
  if (daysRemaining <= 90) return "90D";
  return "VALID";
}
