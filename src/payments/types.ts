export type PaymentKind = "one-time" | "subscription";

export interface CheckoutIntent {
  accessCode: string;
  authorizationUrl: string;
  reference: string;
  amountPesewas: number;
}

export interface InitializeInput {
  email: string;
  months: number;
  reference: string;
  kind: PaymentKind;
}

export interface VerifyResult {
  status: string;
  reference: string;
  amountPesewas: number | null;
  license: string | null;
}

export interface PlanSelection {
  kind: "monthly" | "annual" | "custom" | "subscription";
  months: number;
  amountPesewas: number;
}
