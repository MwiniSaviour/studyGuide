import { describe, expect, it } from "vitest";
import { pollVerification } from "./checkout";
import type { VerifyResult } from "./types";

const result = (status: string): VerifyResult => ({ status, reference: "SG-1", amountPesewas: 500, license: "jws" });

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
