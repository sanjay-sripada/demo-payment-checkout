import { v4 as uuidv4 } from "uuid";
import {
  DEMO_CURRENCY,
  DEMO_ORDER_AMOUNT_PAISE,
  MAX_AUTH_ATTEMPTS,
  type CheckoutRecord,
  type FailureCode,
  type InitiateInstrument,
  type PaymentRecord,
  type ShippingAddress,
} from "../shared/types.js";
import {
  normalizeShippingAddress,
  validateShippingAddress,
} from "../shared/address.js";
import {
  maskInstrument,
  resolveInstrumentKey,
  validateInitiateInstrument,
} from "../shared/instrument.js";
import { usesOtpChallenge } from "../shared/payment-methods.js";
import { intelligenceForPayment } from "../ai-intelligence/service.js";
import { DEMO_CATALOG_ITEMS } from "../shared/demo-catalog.js";
import { paymentRequestFingerprint } from "../shared/idempotency.js";
import { publicShippingSummary } from "../shared/shipping-public.js";
import { MockBankError, mockBankStore } from "../mock-bank/store.js";
import { merchantStore } from "./store.js";

const confirmingLocks = new Set<string>();
const checkoutConfirmLocks = new Set<string>();

export function resetAllStores(): void {
  merchantStore.reset();
  mockBankStore.reset();
  confirmingLocks.clear();
  checkoutConfirmLocks.clear();
}

export function createCheckout(): CheckoutRecord {
  const id = uuidv4();
  const items = DEMO_CATALOG_ITEMS.map((item) => ({ ...item }));
  const amountPaise = items.reduce(
    (sum, item) => sum + item.unitPricePaise * item.quantity,
    0,
  );
  const record: CheckoutRecord = {
    id,
    amountPaise,
    currency: DEMO_CURRENCY,
    items,
    status: "OPEN",
    shippingAddress: null,
    createdAt: new Date().toISOString(),
  };
  merchantStore.checkouts.set(id, record);
  return record;
}

export function getCheckout(id: string): CheckoutRecord | null {
  return merchantStore.checkouts.get(id) ?? null;
}

export function publicCheckout(checkout: CheckoutRecord) {
  return {
    id: checkout.id,
    amountPaise: checkout.amountPaise,
    currency: checkout.currency,
    items: checkout.items,
    status: checkout.status,
    shippingReady: Boolean(checkout.shippingAddress),
    shippingSummary: checkout.shippingAddress
      ? publicShippingSummary(checkout.shippingAddress)
      : null,
  };
}

export function setShippingAddress(checkoutId: string, address: ShippingAddress) {
  const checkout = merchantStore.checkouts.get(checkoutId);
  if (!checkout) {
    return { ok: false as const, status: 404, message: "Checkout not found" };
  }
  if (checkout.status === "PAID") {
    return { ok: false as const, status: 409, message: "Checkout already paid" };
  }
  const normalized = normalizeShippingAddress(address);
  const err = validateShippingAddress(normalized);
  if (err) {
    return { ok: false as const, status: 400, message: err };
  }
  checkout.shippingAddress = normalized;
  merchantStore.checkouts.set(checkoutId, checkout);
  return { ok: true as const, checkout: publicCheckout(checkout) };
}

function publicPayment(p: PaymentRecord) {
  return {
    id: p.id,
    checkoutId: p.checkoutId,
    amountPaise: p.amountPaise,
    currency: p.currency,
    method: p.method,
    status: p.status,
    maskedInstrument: p.maskedInstrument,
    challenge:
      p.status === "CHALLENGE_PENDING" && p.challengeExpiresAt
        ? {
            challengeId: p.challengeId,
            type: usesOtpChallenge(p.method) ? ("OTP" as const) : ("MPIN" as const),
            expiresAt: p.challengeExpiresAt,
            attemptsRemaining: Math.max(0, MAX_AUTH_ATTEMPTS - p.authAttempts),
          }
        : null,
    failureCode: p.failureCode,
    orderId: p.orderId,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function getPaymentPublic(id: string) {
  const p = merchantStore.payments.get(id);
  if (!p) return null;
  refreshExpiry(p);
  return publicPayment(p);
}

function refreshExpiry(p: PaymentRecord): void {
  if (p.status !== "CHALLENGE_PENDING" || !p.challengeExpiresAt) return;
  if (new Date(p.challengeExpiresAt).getTime() < Date.now()) {
    p.status = "EXPIRED";
    p.failureCode = "EXPIRED";
    p.updatedAt = new Date().toISOString();
    if (p.challengeId) {
      mockBankStore.clearChallengeOtp(p.challengeId);
    }
  }
}

function findActivePayment(checkoutId: string): PaymentRecord | null {
  for (const payment of merchantStore.payments.values()) {
    if (payment.checkoutId !== checkoutId) continue;
    refreshExpiry(payment);
    if (payment.status === "CREATED" || payment.status === "CHALLENGE_PENDING") {
      return payment;
    }
  }
  return null;
}

function cancelPayment(payment: PaymentRecord): void {
  if (payment.challengeId) {
    mockBankStore.invalidateChallenge(payment.challengeId);
  }
  payment.status = "FAILED";
  payment.failureCode = "ALREADY_FINALIZED";
  payment.updatedAt = new Date().toISOString();
  merchantStore.payments.set(payment.id, payment);
}

function cancelSiblingPayments(checkoutId: string, keepPaymentId: string): void {
  for (const payment of merchantStore.payments.values()) {
    if (payment.checkoutId !== checkoutId || payment.id === keepPaymentId) continue;
    refreshExpiry(payment);
    if (payment.status === "CREATED" || payment.status === "CHALLENGE_PENDING") {
      cancelPayment(payment);
    }
  }
}

export function initiatePayment(params: {
  checkoutId: string;
  instrument: InitiateInstrument;
  idempotencyKey: string;
}) {
  const fingerprint = paymentRequestFingerprint(params.checkoutId, params.instrument);
  const existingRecord = merchantStore.idempotencyIndex.get(params.idempotencyKey);
  if (existingRecord) {
    const existing = merchantStore.payments.get(existingRecord.paymentId);
    if (existing) {
      refreshExpiry(existing);
      if (existingRecord.fingerprint !== fingerprint) {
        return {
          ok: false as const,
          status: 409,
          code: "INVALID_REQUEST" as FailureCode,
          message: "Idempotency-Key was already used with a different payment instrument",
        };
      }
      return { ok: true as const, payment: publicPayment(existing) };
    }
  }

  const checkout = merchantStore.checkouts.get(params.checkoutId);
  if (!checkout) {
    return { ok: false as const, status: 404, code: "NOT_FOUND" as FailureCode, message: "Checkout not found" };
  }
  if (checkout.status === "PAID") {
    return {
      ok: false as const,
      status: 409,
      code: "ALREADY_FINALIZED" as FailureCode,
      message: "Checkout already paid",
    };
  }

  if (!checkout.shippingAddress) {
    return {
      ok: false as const,
      status: 400,
      code: "INVALID_REQUEST" as FailureCode,
      message: "Shipping address is required before payment",
    };
  }

  const validationError = validateInitiateInstrument(params.instrument);
  if (validationError) {
    return {
      ok: false as const,
      status: 400,
      code: "INVALID_INSTRUMENT" as FailureCode,
      message: validationError,
    };
  }

  const active = findActivePayment(checkout.id);
  if (active) {
    cancelPayment(active);
  }

  const paymentId = uuidv4();
  const now = new Date().toISOString();
  const masked = maskInstrument(params.instrument);
  const instrumentKey = resolveInstrumentKey(params.instrument);

  const payment: PaymentRecord = {
    id: paymentId,
    checkoutId: checkout.id,
    amountPaise: checkout.amountPaise,
    currency: checkout.currency,
    method: params.instrument.method,
    status: "CREATED",
    maskedInstrument: masked,
    challengeId: null,
    challengeExpiresAt: null,
    failureCode: null,
    authAttempts: 0,
    idempotencyKey: params.idempotencyKey,
    orderId: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const challenge = mockBankStore.startChallenge({
      paymentId,
      method: params.instrument.method,
      instrumentKey,
      amountPaise: payment.amountPaise,
    });
    payment.status = "CHALLENGE_PENDING";
    payment.challengeId = challenge.challengeId;
    payment.challengeExpiresAt = challenge.expiresAt;
  } catch (e) {
    if (e instanceof MockBankError && e.code === "UNKNOWN_INSTRUMENT") {
      payment.status = "FAILED";
      payment.failureCode = "AUTH_FAILED";
      payment.updatedAt = new Date().toISOString();
      merchantStore.payments.set(paymentId, payment);
      merchantStore.idempotencyIndex.set(params.idempotencyKey, {
        paymentId,
        fingerprint,
      });
      return { ok: true as const, payment: publicPayment(payment) };
    }
    throw e;
  }

  merchantStore.payments.set(paymentId, payment);
  merchantStore.idempotencyIndex.set(params.idempotencyKey, {
    paymentId,
    fingerprint,
  });
  return { ok: true as const, payment: publicPayment(payment) };
}

export function confirmPayment(params: {
  paymentId: string;
  secret: string;
}) {
  const payment = merchantStore.payments.get(params.paymentId);
  if (!payment) {
    return { ok: false as const, status: 404, code: "NOT_FOUND" as FailureCode, message: "Payment not found" };
  }

  refreshExpiry(payment);
  if (payment.status === "SUCCESS") {
    return { ok: true as const, payment: publicPayment(payment) };
  }
  if (payment.status !== "CHALLENGE_PENDING") {
    return {
      ok: false as const,
      status: 409,
      code: payment.failureCode ?? "ALREADY_FINALIZED",
      message: "Payment cannot be confirmed",
    };
  }

  const checkout = merchantStore.checkouts.get(payment.checkoutId);
  if (checkout?.status === "PAID") {
    cancelPayment(payment);
    return {
      ok: false as const,
      status: 409,
      code: "ALREADY_FINALIZED" as FailureCode,
      message: "Checkout already paid",
      payment: publicPayment(payment),
    };
  }

  if (confirmingLocks.has(params.paymentId) || checkoutConfirmLocks.has(payment.checkoutId)) {
    return {
      ok: false as const,
      status: 409,
      code: "ALREADY_FINALIZED" as FailureCode,
      message: "Confirmation in progress",
    };
  }
  confirmingLocks.add(params.paymentId);
  checkoutConfirmLocks.add(payment.checkoutId);
  try {
    if (!payment.challengeId) {
      return {
        ok: false as const,
        status: 500,
        code: "INVALID_REQUEST" as FailureCode,
        message: "Missing challenge",
      };
    }

    const result = mockBankStore.authenticate({
      challengeId: payment.challengeId,
      secret: params.secret,
    });

    payment.updatedAt = new Date().toISOString();

    if (!result.ok) {
      if (result.reason === "EXPIRED") {
        payment.status = "EXPIRED";
        payment.failureCode = "EXPIRED";
      } else if (result.reason === "LOCKED") {
        payment.status = "FAILED";
        payment.failureCode = "LOCKED";
        payment.authAttempts = MAX_AUTH_ATTEMPTS;
      } else if (result.reason === "INSUFFICIENT_FUNDS") {
        payment.status = "FAILED";
        payment.failureCode = "INSUFFICIENT_FUNDS";
      } else {
        payment.authAttempts = result.attempts;
        payment.failureCode = "AUTH_FAILED";
        if (result.reason === "INVALID_SECRET" && payment.authAttempts < MAX_AUTH_ATTEMPTS) {
          // remain CHALLENGE_PENDING
        } else if (payment.authAttempts >= MAX_AUTH_ATTEMPTS) {
          payment.status = "FAILED";
          payment.failureCode = "LOCKED";
        }
      }
      merchantStore.payments.set(payment.id, payment);
      const status = result.reason === "INVALID_SECRET" ? 401 : 402;
      return {
        ok: false as const,
        status,
        code: payment.failureCode ?? "AUTH_FAILED",
        message: genericAuthMessage(payment.failureCode),
        payment: publicPayment(payment),
      };
    }

    payment.status = "SUCCESS";
    payment.failureCode = null;
    payment.orderId = `ORD-${payment.id.slice(0, 8).toUpperCase()}`;
    const paidCheckout = merchantStore.checkouts.get(payment.checkoutId);
    if (paidCheckout) paidCheckout.status = "PAID";
    merchantStore.payments.set(payment.id, payment);
    cancelSiblingPayments(payment.checkoutId, payment.id);
    return { ok: true as const, payment: publicPayment(payment) };
  } finally {
    confirmingLocks.delete(params.paymentId);
    checkoutConfirmLocks.delete(payment.checkoutId);
  }
}

function genericAuthMessage(code: FailureCode | null): string {
  if (code === "INSUFFICIENT_FUNDS") return "Payment could not be completed due to insufficient funds.";
  if (code === "EXPIRED") return "Authentication challenge has expired.";
  if (code === "LOCKED") return "Authentication failed. Challenge is locked.";
  return "Authentication failed.";
}

export function getDemoInbox(paymentId: string) {
  const payment = merchantStore.payments.get(paymentId);
  if (!payment) return null;
  refreshExpiry(payment);
  if (payment.status !== "CHALLENGE_PENDING") return null;
  return mockBankStore.getOtpForDemo(paymentId);
}

/** Test helper: reject payment if client tries to override checkout amount */
export function assertCheckoutAmountIntegrity(checkoutId: string, requestedAmount?: number): boolean {
  const checkout = merchantStore.checkouts.get(checkoutId);
  if (!checkout) return false;
  if (requestedAmount !== undefined && requestedAmount !== checkout.amountPaise) {
    return false;
  }
  return checkout.amountPaise === DEMO_ORDER_AMOUNT_PAISE;
}

export { publicPayment, intelligenceForPayment };