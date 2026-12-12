import { describe, expect, it } from "vitest";
import { isCheckoutUrlAllowed, pollVerification } from "./checkout";
import type { VerifyResult } from "./types";

const result = (status: string): VerifyResult => ({ status, reference: "SG-1", amountPesewas: 500, license: "jws" });

describe("checkout navigation guard", () => {
  it("allows Paystack and Scalmint hosts", () => {
    expect(isCheckoutUrlAllowed("https://checkout.paystack.com/abc")).toBe(true);
    expect(isCheckoutUrlAllowed("https://www.scalmint.com/api/payments/verify")).toBe(true);
    expect(isCheckoutUrlAllowed("https://scalmint.com/api/payments/verify")).toBe(true);
  });

  it("refuses other origins and non-https navigation", () => {
    expect(isCheckoutUrlAllowed("https://evil.test/pay")).toBe(false);
    expect(isCheckoutUrlAllowed("http://checkout.paystack.com/abc")).toBe(false);
  });
});

describe("payment verification polling", () => {
  it("returns the first successful verification", async () => {
    const verify = async () => result("success");
    expect((await pollVerification(verify, "SG-1", 3, 0))?.status).toBe("success");
  });

  it("keeps polling pending results", async () => {
    const statuses = ["pending", "pending", "success"];
    const verify = async () => result(statuses.shift() ?? "pending");
    expect((await pollVerification(verify, "SG-1", 3, 0))?.status).toBe("success");
  });

  it("stops after the attempt limit", async () => {
    const verify = async () => result("pending");
    expect(await pollVerification(verify, "SG-1", 2, 0)).toBeNull();
  });
});
