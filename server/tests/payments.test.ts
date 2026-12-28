import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { resetAllStores, createCheckout } from "../src/payments/service.js";
import { merchantStore } from "../src/payments/store.js";
import { mockBankStore } from "../src/mock-bank/store.js";
import { luhnCheck, validateCard, validateVpa } from "../src/shared/validation.js";
import { redactForLog } from "../src/shared/redaction.js";
import { DEMO_ORDER_AMOUNT_PAISE } from "../src/shared/types.js";

beforeEach(() => {
  process.env.NODE_ENV = "test";
  resetAllStores();
});

const validShipping = {
  fullName: "Asha Kumar",
  phone: "9876543210",
  line1: "42 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  pinCode: "560034",
};

async function checkoutId(): Promise<string> {
  const res = await request(app).post("/api/checkouts").send();
  return res.body.checkout.id;
}

async function checkoutReadyForPayment(): Promise<string> {
  const id = await checkoutId();
  await request(app).put(`/api/checkouts/${id}/shipping`).send(validShipping);
  return id;
}

describe("validation", () => {
  it("accepts valid Luhn card", () => {
    expect(luhnCheck("4111111111111111")).toBe(true);
    expect(validateCard({ pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" })).toBeNull();
  });

  it("rejects invalid card number", () => {
    expect(validateCard({ pan: "4111111111111112", expiryMonth: "12", expiryYear: "30", cvv: "123" })).not.toBeNull();
  });

  it("rejects expired card", () => {
    expect(
      validateCard({ pan: "4111111111111111", expiryMonth: "01", expiryYear: "20", cvv: "123" }),
    ).not.toBeNull();
  });

  it("rejects invalid VPA", () => {
    expect(validateVpa("not-a-vpa")).not.toBeNull();
    expect(validateVpa("demo@upi")).toBeNull();
  });
});

describe("payment API", () => {
  it("creates checkout with server-owned amount", async () => {
    const res = await request(app).post("/api/checkouts").send();
    expect(res.status).toBe(201);
    expect(res.body.checkout.amountPaise).toBe(DEMO_ORDER_AMOUNT_PAISE);
  });

  it("rejects amount tampering on initiate", async () => {
    const id = await checkoutReadyForPayment();
    const res = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "tamper-key-1")
      .send({
        checkoutId: id,
        method: "CARD",
        amountPaise: 100,
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    expect(res.status).toBe(400);
  });

  it("completes card flow successfully", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "card-success-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    expect(init.status).toBe(201);
    expect(init.body.payment.status).toBe("CHALLENGE_PENDING");

    const inbox = await request(app).get(`/api/demo/inbox?paymentId=${init.body.payment.id}`);
    expect(inbox.body.otp).toMatch(/^\d{6}$/);

    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ otp: inbox.body.otp });
    expect(confirm.status).toBe(200);
    expect(confirm.body.payment.status).toBe("SUCCESS");
    expect(confirm.body.payment.orderId).toBeTruthy();
  });

  it("fails card authentication with wrong OTP", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "card-fail-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ otp: "000000" });
    expect(confirm.status).toBe(401);
    expect(confirm.body.error.message).toMatch(/Authentication failed/i);
  });

  it("completes UPI flow successfully", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "upi-success-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ mpin: "1234" });
    expect(confirm.status).toBe(200);
    expect(confirm.body.payment.status).toBe("SUCCESS");
  });

  it("fails UPI authentication with wrong MPIN", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "upi-fail-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ mpin: "9999" });
    expect(confirm.status).toBe(401);
  });

  it("returns insufficient funds for low-balance card", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "card-nsf-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4000000000000002", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    const inbox = await request(app).get(`/api/demo/inbox?paymentId=${init.body.payment.id}`);
    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ otp: inbox.body.otp });
    expect(confirm.status).toBe(402);
    expect(confirm.body.payment.failureCode).toBe("INSUFFICIENT_FUNDS");
  });

  it("locks challenge after three failed attempts", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "card-lock-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    const paymentId = init.body.payment.id;
    for (let i = 0; i < 3; i++) {
      await request(app).post(`/api/payments/${paymentId}/confirm`).send({ otp: "000000" });
    }
    const get = await request(app).get(`/api/payments/${paymentId}`);
    expect(get.body.payment.status).toBe("FAILED");
    expect(get.body.payment.failureCode).toBe("LOCKED");
  });

  it("rejects expired challenge", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "card-expire-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    const payment = merchantStore.payments.get(init.body.payment.id)!;
    mockBankStore.forceExpireChallenge(payment.challengeId!);
    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ otp: "123456" });
    expect(confirm.status).toBe(402);
    expect(confirm.body.payment.failureCode).toBe("EXPIRED");
  });

  it("is idempotent on duplicate initiation", async () => {
    const id = await checkoutReadyForPayment();
    const body = {
      checkoutId: id,
      method: "UPI",
      upi: { vpa: "demo@upi" },
    };
    const first = await request(app).post("/api/payments").set("Idempotency-Key", "idem-key-0001").send(body);
    const second = await request(app).post("/api/payments").set("Idempotency-Key", "idem-key-0001").send(body);
    expect(first.body.payment.id).toBe(second.body.payment.id);
  });

  it("is idempotent on duplicate successful confirm", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "idem-confirm-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    const paymentId = init.body.payment.id;
    const first = await request(app).post(`/api/payments/${paymentId}/confirm`).send({ mpin: "1234" });
    const second = await request(app).post(`/api/payments/${paymentId}/confirm`).send({ mpin: "1234" });
    expect(first.body.payment.status).toBe("SUCCESS");
    expect(second.body.payment.status).toBe("SUCCESS");
    expect(second.body.payment.orderId).toBe(first.body.payment.orderId);
  });

  it("redacts secrets in logs helper", () => {
    const redacted = redactForLog({ pan: "4111111111111111", otp: "123456", checkoutId: "abc" }) as Record<
      string,
      string
    >;
    expect(redacted.pan).toBe("[REDACTED]");
    expect(redacted.otp).toBe("[REDACTED]");
    expect(redacted.checkoutId).toBe("abc");
  });

  it("rejects idempotency key reuse for a different checkout", async () => {
    const firstId = await checkoutReadyForPayment();
    const secondId = await checkoutReadyForPayment();
    const first = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "shared-idem-key")
      .send({ checkoutId: firstId, method: "UPI", upi: { vpa: "demo@upi" } });
    expect(first.status).toBe(201);
    const second = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "shared-idem-key")
      .send({ checkoutId: secondId, method: "UPI", upi: { vpa: "demo@upi" } });
    expect(second.status).toBe(409);
  });

  it("cancels the previous challenge when paying again on the same checkout", async () => {
    const id = await checkoutReadyForPayment();
    const first = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "replace-pay-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    const second = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "replace-pay-2")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    expect(second.status).toBe(201);
    const stale = await request(app).get(`/api/payments/${first.body.payment.id}`);
    expect(stale.body.payment.status).toBe("FAILED");
    const confirmStale = await request(app)
      .post(`/api/payments/${first.body.payment.id}/confirm`)
      .send({ mpin: "1234" });
    expect(confirmStale.status).toBe(409);
  });

  it("rejects confirming a second payment after the checkout is paid", async () => {
    const id = await checkoutReadyForPayment();
    const first = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "paid-once-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    const paid = await request(app)
      .post(`/api/payments/${first.body.payment.id}/confirm`)
      .send({ mpin: "1234" });
    expect(paid.body.payment.status).toBe("SUCCESS");

    const second = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "paid-once-2")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    expect(second.status).toBe(409);
  });

  it("clears demo OTP after successful card payment", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "otp-clear-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    const inbox = await request(app).get(`/api/demo/inbox?paymentId=${init.body.payment.id}`);
    const otp = inbox.body.otp;
    await request(app).post(`/api/payments/${init.body.payment.id}/confirm`).send({ otp });
    const after = await request(app).get(`/api/demo/inbox?paymentId=${init.body.payment.id}`);
    expect(after.status).toBe(404);
  });

  it("allows only one successful debit under concurrent confirm", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "concurrent-upi-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    const paymentId = init.body.payment.id;
    const [a, b] = await Promise.all([
      request(app).post(`/api/payments/${paymentId}/confirm`).send({ mpin: "1234" }),
      request(app).post(`/api/payments/${paymentId}/confirm`).send({ mpin: "1234" }),
    ]);
    const bodies = [a.body, b.body];
    const success = bodies.filter((b) => b.payment?.status === "SUCCESS");
    expect(success.length).toBeGreaterThanOrEqual(1);
    if (success.length === 2) {
      expect(success[0].payment.orderId).toBe(success[1].payment.orderId);
    }
    const checkout = merchantStore.checkouts.get(id);
    expect(checkout?.status).toBe("PAID");
  });

  it("does not return pan in payment response", async () => {
    const id = await checkoutReadyForPayment();
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "no-pan-1")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    expect(JSON.stringify(init.body)).not.toContain("4111111111111111");
    expect(init.body.payment.maskedInstrument.last4).toBe("1111");
  });
});

describe("checkout service", () => {
  it("ignores client-provided amount conceptually", () => {
    const c = createCheckout();
    expect(c.amountPaise).toBe(DEMO_ORDER_AMOUNT_PAISE);
  });
});