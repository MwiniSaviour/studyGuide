import { readSetting } from "../preferences";

export interface PaymentConfig {
  enabled: boolean;
  baseUrl: string;
  licenseKeyJwk: JsonWebKey | null;
}

export function readPaymentConfig(read: (key: string) => string | null = readSetting): PaymentConfig {
  const baseUrl = read("studyguide:payments-api")
    || import.meta.env.VITE_PAYMENTS_SHARED_API_BASE_URL
    || "https://scaldive.scalmint.com";
  const keyText = read("studyguide:payments-key") || import.meta.env.VITE_PAYMENTS_LICENSE_PUBLIC_KEY || "";
  let licenseKeyJwk: JsonWebKey | null = null;
  try {
    const parsed = JSON.parse(keyText) as JsonWebKey;
    if (parsed && parsed.kty === "EC" && parsed.crv === "P-256" && parsed.x && parsed.y) licenseKeyJwk = parsed;
  } catch {}
  const enabled = licenseKeyJwk !== null
    && (read("studyguide:payments-enabled") === "1" || import.meta.env.VITE_PAYMENTS_ENABLED === "1");
  return { enabled, baseUrl: baseUrl.replace(/\/+$/, ""), licenseKeyJwk };
}
