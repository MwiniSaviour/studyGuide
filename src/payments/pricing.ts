export type PlanKind = "monthly" | "annual" | "custom" | "subscription";

export const MONTH_MS = 30 * 86_400_000;
export const TRIAL_MS = 7 * 86_400_000;
export const MONTH_PRICE_PESEWAS = 500;
export const ANNUAL_PRICE_PESEWAS = 5000;

export function monthsToPricePesewas(months: number): number {
  return Math.max(0, Math.floor(months)) * MONTH_PRICE_PESEWAS;
}

export function planPricePesewas(kind: PlanKind, months = 1): number {
  if (kind === "annual") return ANNUAL_PRICE_PESEWAS;
  if (kind === "custom") return monthsToPricePesewas(months);
  return MONTH_PRICE_PESEWAS;
}

export function extendExpiry(expiryMs: number, months: number, nowMs: number): number {
  return Math.max(expiryMs, nowMs) + Math.max(0, Math.floor(months)) * MONTH_MS;
}

export function trialDay(firstLaunchMs: number, nowMs: number): number {
  if (!Number.isFinite(firstLaunchMs) || firstLaunchMs < 0) return 8;
  return Math.min(8, Math.floor(Math.max(0, nowMs - firstLaunchMs) / 86_400_000) + 1);
}
