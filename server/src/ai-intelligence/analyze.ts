import type { IntelligenceInput, PaymentIntelligence, RiskLevel, RiskSignal } from "./types.js";

function levelFromSignals(signals: RiskSignal[]): RiskLevel {
  if (signals.some((s) => s.code === "CHECKOUT_ALREADY_PAID" || s.code === "AUTH_LOCKOUT")) {
    return "ELEVATED";
  }
  if (signals.length >= 2) return "MEDIUM";
  if (signals.length === 1) return "MEDIUM";
  return "LOW";
}

function buildExplanation(level: RiskLevel, signals: RiskSignal[]): string {
  if (signals.length === 0) {
    return "No elevated risk signals for this demo transaction. Standard verification still applies.";
  }
  const summary = signals.map((s) => s.message).join(" ");
  const prefix =
    level === "ELEVATED"
      ? "Elevated attention recommended."
      : level === "MEDIUM"
        ? "Review suggested before completing payment."
        : "Low risk.";
  return `${prefix} ${summary}`.trim();
}

/** Explainable rules only — no secrets, no authorization decisions. */
export function analyzePaymentIntelligence(input: IntelligenceInput): PaymentIntelligence {
  const signals: RiskSignal[] = [];

  if (input.checkoutPaid) {
    signals.push({
      code: "CHECKOUT_ALREADY_PAID",
      message: "This checkout is already marked paid.",
    });
  }

  if (input.amountPaise >= 200_000) {
    signals.push({
      code: "HIGH_TICKET",
      message: `Order total is ${(input.amountPaise / 100).toFixed(0)} INR (demo catalog fixed amount).`,
    });
  }

  if (input.priorAttemptsOnCheckout > 0) {
    signals.push({
      code: "RETRY_ACTIVITY",
      message: `${input.priorAttemptsOnCheckout} earlier payment attempt(s) on this checkout.`,
    });
  }

  if (input.authAttempts > 0 && input.status === "CHALLENGE_PENDING") {
    signals.push({
      code: "FAILED_AUTH_ATTEMPTS",
      message: `${input.authAttempts} failed verification attempt(s) on this payment.`,
    });
  }

  if (input.failureCode === "LOCKED" || input.failureCode === "INSUFFICIENT_FUNDS") {
    signals.push({
      code: "AUTH_LOCKOUT",
      message: `Last failure code: ${input.failureCode}.`,
    });
  }

  if (input.challengeType === "OTP" && input.method !== "CARD") {
    signals.push({
      code: "OTP_METHOD",
      message: "Non-UPI method uses inbox OTP in this demo (not production SMS).",
    });
  }

  const recommendedActions: string[] = [];
  if (signals.some((s) => s.code === "FAILED_AUTH_ATTEMPTS")) {
    recommendedActions.push("Confirm OTP or MPIN carefully before retrying.");
  }
  if (signals.some((s) => s.code === "RETRY_ACTIVITY")) {
    recommendedActions.push("Avoid starting duplicate payments; use one active method.");
  }
  if (signals.some((s) => s.code === "CHECKOUT_ALREADY_PAID")) {
    recommendedActions.push("Do not submit another payment for this checkout.");
  }
  if (recommendedActions.length === 0) {
    recommendedActions.push("Complete verification with AI Pay; totals stay server-side.");
  }

  const riskLevel = levelFromSignals(signals);
  return {
    riskLevel,
    signals,
    recommendedActions,
    explanation: buildExplanation(riskLevel, signals),
    source: "deterministic",
  };
}