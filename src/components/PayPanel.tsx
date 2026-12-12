import { useEffect, useState } from "react";
import { planPricePesewas, validityRange } from "../payments/pricing";
import type { PlanSelection } from "../payments/types";

function ContactlessIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M6.5 7.5a7 7 0 0 1 0 9" />
      <path d="M10.5 4.5a12 12 0 0 1 0 15" />
      <path d="M14.5 1.5a17 17 0 0 1 0 21" />
    </svg>
  );
}

export interface PayPanelProps {
  status: string;
  message?: string;
  busy?: boolean;
  onPay?: (plan: PlanSelection, email: string) => void;
  onRestore?: (email: string, reference: string) => void;
  onBack?: () => void;
  checkoutUrl?: string;
  onCloseCheckout?: () => void;
}

export function PayPanel({
  status, message = "", busy = false, onPay, onRestore, onBack,
  checkoutUrl = "", onCloseCheckout,
}: PayPanelProps) {
  const [email, setEmail] = useState("");
  const [reference, setReference] = useState("");
  const [online, setOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const pay = (kind: "six-months" | "annual", months: number) => {
    onPay?.({ kind, months, amountPesewas: planPricePesewas(kind, months) }, email);
  };

  return (
    <section className="pay-panel" aria-label="Subscription">
      <button className="pay-breadcrumb" onClick={onBack}>← Back to library</button>
      {!online && <p className="pay-offline" role="status">You're offline. Connect to pay or restore.</p>}
      <div className="pay-panel-head">
        <span className="library-eyebrow">YOUR ACCESS</span>
        <h1>{status}</h1>
      </div>
      <div className="pay-card">
        <label className="pay-field gold-field">Email
          <input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
        </label>
        <label className="pay-field gold-field">Reference
          <input value={reference} onChange={event => setReference(event.target.value)} placeholder="SG-..." />
        </label>
        <div className="pay-card-options">
          <div className="pay-card-option silver">
            <span className="pay-card-top"><span className="pay-card-tier">SILVER</span><span className="pay-card-brand">studyGuide</span></span>
            <span className="pay-card-chip" aria-hidden="true" />
            <span className="pay-card-waves" aria-hidden="true"><ContactlessIcon /></span>
            <span className="pay-card-valid">
              <small>VALID THRU</small>
              <span className="pay-card-number">{validityRange(6)}</span>
            </span>
            <span className="pay-card-foot">
              <span>6 MONTHS · GH30</span>
              <button className="pay-now" disabled={!online || busy || !email} onClick={() => pay("six-months", 6)}>Pay Now</button>
            </span>
            <span className="pay-card-globe" aria-hidden="true" />
          </div>
          <div className="pay-card-option gold">
            <span className="pay-card-top"><span className="pay-card-tier">GOLD</span><span className="pay-card-brand">studyGuide</span></span>
            <span className="pay-card-chip" aria-hidden="true" />
            <span className="pay-card-waves" aria-hidden="true"><ContactlessIcon /></span>
            <span className="pay-card-valid">
              <small>VALID THRU</small>
              <span className="pay-card-number">{validityRange(12)}</span>
            </span>
            <span className="pay-card-foot">
              <span>1 YEAR · GH50</span>
              <button className="pay-now" disabled={!online || busy || !email} onClick={() => pay("annual", 12)}>Pay Now</button>
            </span>
            <span className="pay-card-globe" aria-hidden="true" />
          </div>
        </div>
        <div className="pay-row">
          <button className="pay-secondary" disabled={!online || busy || !email || !reference}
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
