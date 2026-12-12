import { useState } from "react";
import { planPricePesewas } from "../payments/pricing";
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
  const [email, setEmail] = useState("");
  const [reference, setReference] = useState("");

  const pay = (kind: "six-months" | "annual", months: number) => {
    onPay?.({ kind, months, amountPesewas: planPricePesewas(kind, months) }, email);
  };

  return (
    <section className="pay-panel" aria-label="Subscription">
      <div className="pay-panel-head">
        <span className="library-eyebrow">YOUR ACCESS</span>
        <h1>{status}</h1>
      </div>
      <div className="pay-card">
        <label className="pay-field">Email
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
        </label>
        <div className="pay-card-options">
          <button className="pay-card-option silver" disabled={busy || !email} onClick={() => pay("six-months", 6)}>
            <span className="pay-card-top"><span className="pay-card-brand">studyGuide</span><span className="pay-card-tier">SILVER</span></span>
            <span className="pay-card-chip" aria-hidden="true" />
            <span className="pay-card-waves" aria-hidden="true" />
            <span className="pay-card-number">30 · 06</span>
            <span className="pay-card-foot"><span>6 MONTHS · GH30</span><span className="pay-card-valid">VALID<br />6 MONTHS</span></span>
            <span className="pay-card-globe" aria-hidden="true" />
          </button>
          <button className="pay-card-option gold" disabled={busy || !email} onClick={() => pay("annual", 12)}>
            <span className="pay-card-top"><span className="pay-card-brand">studyGuide</span><span className="pay-card-tier">GOLD</span></span>
            <span className="pay-card-chip" aria-hidden="true" />
            <span className="pay-card-waves" aria-hidden="true" />
            <span className="pay-card-number">50 · 12</span>
            <span className="pay-card-foot"><span>1 YEAR · GH50</span><span className="pay-card-valid">VALID<br />1 YEAR</span></span>
            <span className="pay-card-globe" aria-hidden="true" />
          </button>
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
