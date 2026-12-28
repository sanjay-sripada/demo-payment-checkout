export const PAYMENT_METHODS = [
  "CARD",
  "UPI",
  "WALLET",
  "EMI",
  "NETBANKING",
  "PAY_LATER",
  "PAYPAL",
  "APPLE_PAY",
  "AMAZON_PAY",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export function isPaymentMethod(value: string): value is PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value);
}

export function usesOtpChallenge(method: PaymentMethod): boolean {
  return method !== "UPI";
}