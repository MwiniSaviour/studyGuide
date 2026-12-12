import type { CheckoutIntent } from "./types";

const INLINE_SCRIPT = "https://js.paystack.co/v1/inline.js";

interface PaystackInlineOptions {
  key: string;
  email: string;
  amount: number;
  access_code: string;
  ref: string;
  currency: string;
  channels: string[];
  callback: () => void;
  onClose: () => void;
}

interface PaystackInline {
  setup(options: PaystackInlineOptions): { openIframe(): void };
}

type PaystackWindow = Window & { PaystackPop?: PaystackInline };

function loadInline(view: PaystackWindow): Promise<PaystackInline | null> {
  if (view.PaystackPop) return Promise.resolve(view.PaystackPop);
  return new Promise(resolve => {
    const script = view.document.createElement("script");
    script.src = INLINE_SCRIPT;
    script.async = true;
    script.onload = () => resolve(view.PaystackPop ?? null);
    script.onerror = () => resolve(null);
    view.document.head.appendChild(script);
  });
}

export async function openPaystackInline(
  view: Window,
  key: string,
  email: string,
  intent: CheckoutIntent,
): Promise<boolean> {
  const pop = await loadInline(view as PaystackWindow);
  if (!pop || !key) return false;
  return new Promise(resolve => {
    let settled = false;
    const finish = (paid: boolean) => {
      if (settled) return;
      settled = true;
      resolve(paid);
    };
    pop.setup({
      key, email, amount: intent.amountPesewas, access_code: intent.accessCode,
      ref: intent.reference, currency: "GHS", channels: ["mobile_money", "card"],
      callback: () => finish(true), onClose: () => finish(false),
    }).openIframe();
  });
}
