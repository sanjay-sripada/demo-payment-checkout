import { createHash } from "node:crypto";
import type { InitiateInstrument } from "./types.js";
import { normalizePan, normalizeVpa } from "./validation.js";

/**
 * Stable fingerprint for idempotency replay. Never includes CVV, OTP, or MPIN.
 */
export function paymentRequestFingerprint(
  checkoutId: string,
  instrument: InitiateInstrument,
): string {
  const parts: string[] = ["v1", checkoutId, instrument.method];
  switch (instrument.method) {
    case "CARD":
      parts.push(
        normalizePan(instrument.card.pan),
        instrument.card.expiryMonth.trim(),
        instrument.card.expiryYear.trim(),
      );
      break;
    case "UPI":
      parts.push(normalizeVpa(instrument.upi.vpa));
      break;
    case "WALLET":
      parts.push(instrument.wallet.mobile.replace(/\s/g, ""));
      break;
    case "NETBANKING":
      parts.push(instrument.netbanking.bankCode.trim().toUpperCase());
      break;
    case "EMI":
      parts.push(String(instrument.emi.tenureMonths));
      break;
    case "PAY_LATER":
      parts.push(instrument.payLater.provider.trim().toUpperCase());
      break;
    case "AMAZON_PAY":
      parts.push(instrument.amazonPay.loginId.trim().toLowerCase());
      break;
    case "APPLE_PAY":
      parts.push(instrument.applePay.deviceId.trim().toLowerCase());
      break;
    case "PAYPAL":
      parts.push(instrument.paypal.email.trim().toLowerCase());
      break;
  }
  return createHash("sha256").update(parts.join("\0")).digest("hex");
}