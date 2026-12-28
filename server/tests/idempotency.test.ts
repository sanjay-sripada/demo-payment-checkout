import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { resetAllStores } from "../src/payments/service.js";
import { paymentRequestFingerprint } from "../src/shared/idempotency.js";

beforeEach(() => {
  resetAllStores();
});

describe("payment request fingerprint", () => {
  it("matches for same card without CVV in fingerprint", () => {
    const checkoutId = "chk-1";
    const base = {
      method: "CARD" as const,
      card: {
        pan: "4111111111111111",
        expiryMonth: "12",
        expiryYear: "30",
        cvv: "123",
      },
    };
    const altCvv = { ...base, card: { ...base.card, cvv: "999" } };
    expect(paymentRequestFingerprint(checkoutId, base)).toBe(
      paymentRequestFingerprint(checkoutId, altCvv),
    );
  });

  it("differs when PAN changes", () => {
    const checkoutId = "chk-1";
    const a = {
      method: "CARD" as const,
      card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
    };
    const b = {
      method: "CARD" as const,
      card: { pan: "4000000000000002", expiryMonth: "12", expiryYear: "30", cvv: "123" },
    };
    expect(paymentRequestFingerprint(checkoutId, a)).not.toBe(
      paymentRequestFingerprint(checkoutId, b),
    );
  });
});

describe("idempotency API", () => {
  const validShipping = {
    fullName: "Asha Kumar",
    phone: "9876543210",
    line1: "42 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    pinCode: "560034",
  };

  async function readyCheckout(): Promise<string> {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    await request(app).put(`/api/checkouts/${id}/shipping`).send(validShipping);
    return id;
  }

  it("rejects same idempotency key with different instrument on same checkout", async () => {
    const id = await readyCheckout();
    const key = "instrument-mismatch";
    const upi = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", key)
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    expect(upi.status).toBe(201);
    const card = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", key)
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    expect(card.status).toBe(409);
    expect(card.body.error.message).toMatch(/different payment instrument/i);
  });
});