// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { openPaystackInline } from "./inlineCheckout";
import type { CheckoutIntent } from "./types";

const intent: CheckoutIntent = {
  accessCode: "AC123", authorizationUrl: "https://checkout.paystack.com/AC123",
  reference: "SG-1", amountPesewas: 3000,
};

describe("Paystack inline checkout", () => {
  it("opens the access-code popup with GHS payment details", async () => {
    let callback = () => {};
    const openIframe = vi.fn();
    const setup = vi.fn((options: { callback: () => void }) => {
      callback = options.callback;
      return { openIframe };
    });
    (window as unknown as { PaystackPop?: unknown }).PaystackPop = { setup };
    const pending = openPaystackInline(window, "pk_test_x", "a@b.com", intent);
    await vi.waitFor(() => expect(setup).toHaveBeenCalled());
    callback();
    expect(await pending).toBe(true);
    expect(openIframe).toHaveBeenCalledTimes(1);
    expect((window as unknown as { PaystackPop: { setup: ReturnType<typeof vi.fn> } }).PaystackPop.setup)
      .toHaveBeenCalledWith(expect.objectContaining({
        key: "pk_test_x", email: "a@b.com", amount: 3000,
        access_code: "AC123", ref: "SG-1", currency: "GHS",
      }));
  });

  it("resolves false when the popup closes without payment", async () => {
    let onClose = () => {};
    const setup = vi.fn((options: { onClose: () => void }) => {
      onClose = options.onClose;
      return { openIframe: vi.fn() };
    });
    (window as unknown as { PaystackPop?: unknown }).PaystackPop = { setup };
    const pending = openPaystackInline(window, "pk_test_x", "a@b.com", intent);
    await vi.waitFor(() => expect(setup).toHaveBeenCalled());
    onClose();
    expect(await pending).toBe(false);
  });
});
