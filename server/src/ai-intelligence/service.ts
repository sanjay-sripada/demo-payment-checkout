import { merchantStore } from "../payments/store.js";
import { usesOtpChallenge } from "../shared/payment-methods.js";
import type { PaymentMethod } from "../shared/payment-methods.js";
import { analyzePaymentIntelligence } from "./analyze.js";
import type { PaymentIntelligence } from "./types.js";

export function intelligenceForPayment(paymentId: string): PaymentIntelligence | null {
  const payment = merchantStore.payments.get(paymentId);
  if (!payment) return null;

  const checkout = merchantStore.checkouts.get(payment.checkoutId);
  let priorAttemptsOnCheckout = 0;
  for (const p of merchantStore.payments.values()) {
    if (p.checkoutId === payment.checkoutId && p.id !== payment.id) {
      priorAttemptsOnCheckout += 1;
    }
  }

  const challengeType =
    payment.status === "CHALLENGE_PENDING"
      ? usesOtpChallenge(payment.method as PaymentMethod)
        ? ("OTP" as const)
        : ("MPIN" as const)
      : null;

  return analyzePaymentIntelligence({
    paymentId: payment.id,
    checkoutId: payment.checkoutId,
    method: payment.method,
    amountPaise: payment.amountPaise,
    status: payment.status,
    authAttempts: payment.authAttempts,
    failureCode: payment.failureCode,
    checkoutPaid: checkout?.status === "PAID",
    priorAttemptsOnCheckout,
    challengeType,
  });
}