import { describe, expect, it } from "vitest";
import { extendExpiry, monthsToPricePesewas, planPricePesewas, trialDay } from "./pricing";

describe("Paystack pricing", () => {
  it("prices the silver six-month card at GH30", () => {
    expect(monthsToPricePesewas(6)).toBe(3000);
    expect(planPricePesewas("six-months")).toBe(3000);
  });

  it("prices the gold one-year card at GH50", () => {
    expect(planPricePesewas("annual")).toBe(5000);
    expect(monthsToPricePesewas(12)).toBe(5000);
  });

  it("extends expiry by fixed months from the later of now or current expiry", () => {
    expect(extendExpiry(1_000_000, 1, 0)).toBe(1_000_000 + 30 * 86_400_000);
    expect(extendExpiry(0, 12, 5_000)).toBe(5_000 + 360 * 86_400_000);
  });

  it("counts trial days from first launch and caps at seven", () => {
    const day = 86_400_000;
    expect(trialDay(0, day * 5 + 1)).toBe(6);
    expect(trialDay(0, day * 30)).toBe(8);
  });
});
