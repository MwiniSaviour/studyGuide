import { useState } from "react";
import { monthsToPricePesewas, planPricePesewas } from "../payments/pricing";
import type { PlanSelection } from "../payments/types";

export interface PayPanelProps {
  status: string;
  message?: string;
  busy?: boolean;
  onPay?: (plan: PlanSelection, email: string) => void;
  onRestore?: (email: string, reference: string) => void;
  checkoutUrl?: string;
  onCloseCheckout?: () => void;
}

export function PayPanel({ status, message = "", busy = false, onPay, onRestore, checkoutUrl = "", onCloseCheckout }: PayPanelProps) {
  const [months, setMonths] = useState(1);
  const [email, setEmail] = useState("");
  const [reference, setReference] = useState("");

  const pay = (kind: PlanSelection["kind"], selectedMonths: number) => {
    onPay?.({ kind, months: selectedMonths, amountPesewas: planPricePesewas(kind, selectedMonths) }, email);
  };

  return (
    <section className="pay-panel" aria-label="Payment and license">
      <div className="pay-panel-head">
        <span className="library-eyebrow">YOUR ACCESS</span>
        <h1>{status}</h1>
      </div>
      <div className="pay-card">
        <label className="pay-field">Email
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
        </label>
        <div className="pay-plans">
          <button className="pay-plan" disabled={busy || !email} onClick={() => pay("monthly", 1)}>
            <strong>1 month</strong><span>GH5</span>
          </button>
          <button className="pay-plan recommended" disabled={busy || !email} onClick={() => pay("annual", 12)}>
            <strong>12 months</strong><span>GH50</span>
          </button>
        </div>
        <label className="pay-field">
          Custom months
          <input type="number" min={1} max={60} value={months}
            onChange={event => setMonths(Math.min(60, Math.max(1, Number(event.target.value) || 1)))} />
        </label>
        <div className="pay-row">
          <strong>GH{monthsToPricePesewas(months) / 100}</strong>
          <button className="pay-primary" disabled={busy || !email} onClick={() => pay("custom", months)}>Pay</button>
        </div>
        <label className="pay-field">Reference
          <input value={reference} onChange={event => setReference(event.target.value)} placeholder="SG-..." />
        </label>
        <div className="pay-row">
          <button className="pay-secondary" disabled={busy || !email || !reference}
            onClick={() => onRestore?.(email, reference)}>Restore</button>
          <span className="pay-message" role="status">{message}</span>
        </div>
      </div>
      {checkoutUrl && (
        <div className="pay-checkout">
          <button className="pay-secondary" onClick={onCloseCheckout}>Close</button>
          <iframe src={checkoutUrl} title="Secure payment" referrerPolicy="no-referrer" />
        </div>
      )}
    </section>
  );
}
