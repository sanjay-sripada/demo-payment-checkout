export interface ShippingAddress {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pinCode: string;
}

export interface ShippingSummary {
  fullName: string;
  city: string;
  state: string;
  pinCode: string;
  phoneMasked: string;
  hasLine2: boolean;
}

export interface Checkout {
  id: string;
  amountPaise: number;
  currency: string;
  items: { sku: string; name: string; quantity: number; unitPricePaise: number }[];
  status: string;
  /** Filled client-side after save; public API returns summary only. */
  shippingAddress?: ShippingAddress | null;
  shippingReady?: boolean;
  shippingSummary?: ShippingSummary | null;
}

export async function saveShippingAddress(
  checkoutId: string,
  address: ShippingAddress,
): Promise<Checkout> {
  const data = await parseJson<{ checkout: Checkout }>(
    await fetch(`/api/checkouts/${encodeURIComponent(checkoutId)}/shipping`, {
      method: "PUT",
      headers: merchantApiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(address),
    }),
  );
  return data.checkout;
}

export type PaymentMethodId =
  | "CARD"
  | "UPI"
  | "WALLET"
  | "EMI"
  | "NETBANKING"
  | "PAY_LATER"
  | "PAYPAL"
  | "APPLE_PAY"
  | "AMAZON_PAY";

export interface Payment {
  id: string;
  checkoutId: string;
  amountPaise: number;
  currency: string;
  method: PaymentMethodId;
  status: string;
  maskedInstrument: {
    brand?: string;
    last4?: string;
    maskedVpa?: string;
    displayLabel?: string;
  } | null;
  challenge: {
    type: "OTP" | "MPIN";
    expiresAt: string;
    attemptsRemaining: number;
  } | null;
  failureCode: string | null;
  orderId: string | null;
}

export class ApiError extends Error {
  payment?: Payment;
  constructor(message: string, payment?: Payment) {
    super(message);
    this.payment = payment;
  }
}

const merchantApiKey = import.meta.env.VITE_MERCHANT_API_KEY?.trim() ?? "";

function merchantApiHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (merchantApiKey) {
    headers.Authorization = `Bearer ${merchantApiKey}`;
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    const err = data as { error?: { message?: string }; payment?: Payment };
    throw new ApiError(err.error?.message ?? "Request failed", err.payment);
  }
  return data as T;
}

export async function fetchPayment(paymentId: string): Promise<Payment> {
  const data = await parseJson<{ payment: Payment }>(
    await fetch(`/api/payments/${encodeURIComponent(paymentId)}`, {
      headers: merchantApiHeaders(),
    }),
  );
  return data.payment;
}

export async function createCheckout(): Promise<Checkout> {
  const data = await parseJson<{ checkout: Checkout }>(
    await fetch("/api/checkouts", { method: "POST", headers: merchantApiHeaders() }),
  );
  return data.checkout;
}

export async function initiateAiPayPayment(params: {
  checkoutId: string;
  idempotencyKey: string;
  method: PaymentMethodId;
  body: Record<string, unknown>;
}): Promise<Payment> {
  const data = await parseJson<{ payment: Payment }>(
    await fetch("/api/payments", {
      method: "POST",
      headers: merchantApiHeaders({
        "Content-Type": "application/json",
        "Idempotency-Key": params.idempotencyKey,
      }),
      body: JSON.stringify({
        checkoutId: params.checkoutId,
        method: params.method,
        ...params.body,
      }),
    }),
  );
  return data.payment;
}

export async function confirmPayment(
  paymentId: string,
  body: { otp?: string; mpin?: string },
): Promise<Payment> {
  const data = await parseJson<{ payment: Payment }>(
    await fetch(`/api/payments/${paymentId}/confirm`, {
      method: "POST",
      headers: merchantApiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    }),
  );
  return data.payment;
}

export async function fetchDemoOtp(paymentId: string): Promise<string | null> {
  const res = await fetch(`/api/demo/inbox?paymentId=${encodeURIComponent(paymentId)}`, {
    headers: merchantApiHeaders(),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { otp: string | null };
  return data.otp;
}

export function formatInr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
}