export const DEMO_ORDER_AMOUNT_PAISE = 249_900;
export const DEMO_CURRENCY = "INR";
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const MAX_AUTH_ATTEMPTS = 3;

import type { PaymentMethod } from "./payment-methods.js";
export type { PaymentMethod };

export type PaymentStatus =
  | "CREATED"
  | "CHALLENGE_PENDING"
  | "SUCCESS"
  | "FAILED"
  | "EXPIRED";

export type ChallengeType = "OTP" | "MPIN";

export type FailureCode =
  | "AUTH_FAILED"
  | "INSUFFICIENT_FUNDS"
  | "EXPIRED"
  | "LOCKED"
  | "INVALID_INSTRUMENT"
  | "INVALID_REQUEST"
  | "NOT_FOUND"
  | "ALREADY_FINALIZED";

export interface CheckoutItem {
  sku: string;
  name: string;
  quantity: number;
  unitPricePaise: number;
}

export interface ShippingAddress {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pinCode: string;
}

export interface CheckoutRecord {
  id: string;
  amountPaise: number;
  currency: string;
  items: CheckoutItem[];
  status: "OPEN" | "PAID" | "FAILED";
  shippingAddress: ShippingAddress | null;
  createdAt: string;
}

export interface MaskedInstrument {
  method: PaymentMethod;
  brand?: string;
  last4?: string;
  expiryMonth?: string;
  expiryYear?: string;
  maskedVpa?: string;
  displayLabel?: string;
}

export interface ChallengeInfo {
  challengeId: string;
  type: ChallengeType;
  expiresAt: string;
  attemptsRemaining: number;
}

export interface PaymentRecord {
  id: string;
  checkoutId: string;
  amountPaise: number;
  currency: string;
  method: PaymentMethod;
  status: PaymentStatus;
  maskedInstrument: MaskedInstrument | null;
  challengeId: string | null;
  challengeExpiresAt: string | null;
  failureCode: FailureCode | null;
  authAttempts: number;
  idempotencyKey: string;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardInstrumentInput {
  pan: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
}

export interface UpiInstrumentInput {
  vpa: string;
}

export type InitiateInstrument =
  | { method: "CARD"; card: CardInstrumentInput }
  | { method: "UPI"; upi: UpiInstrumentInput }
  | { method: "WALLET"; wallet: { mobile: string } }
  | { method: "NETBANKING"; netbanking: { bankCode: string } }
  | { method: "EMI"; emi: { tenureMonths: number } }
  | { method: "PAY_LATER"; payLater: { provider: string } }
  | { method: "AMAZON_PAY"; amazonPay: { loginId: string } }
  | { method: "APPLE_PAY"; applePay: { deviceId: string } }
  | { method: "PAYPAL"; paypal: { email: string } };