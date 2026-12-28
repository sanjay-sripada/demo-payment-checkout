import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { resetAllStores } from "../src/payments/service.js";
import { analyzePaymentIntelligence } from "../src/ai-intelligence/analyze.js";

describe("analyzePaymentIntelligence", () => {
  it("flags retry activity with deterministic explanation", () => {
    const intel = analyzePaymentIntelligence({
      paymentId: "p1",
      checkoutId: "c1",
      method: "UPI",
      amountPaise: 249_900,
      status: "CHALLENGE_PENDING",
      authAttempts: 0,
      failureCode: null,
      checkoutPaid: false,
      priorAttemptsOnCheckout: 2,
      challengeType: "MPIN",
    });
    expect(intel.source).toBe("deterministic");
    expect(intel.signals.some((s) => s.code === "RETRY_ACTIVITY")).toBe(true);
    expect(intel.explanation).toMatch(/earlier payment attempt/i);
  });
});

describe("intelligence API", () => {
  const validShipping = {
    fullName: "Asha Kumar",
    phone: "9876543210",
    line1: "42 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    pinCode: "560034",
  };

  beforeEach(() => resetAllStores());

  it("returns intelligence on payment initiate without secrets", async () => {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    await request(app).put(`/api/checkouts/${id}/shipping`).send(validShipping);
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "intel-init-1")
      .send({ checkoutId: id, method: "UPI", upi: { vpa: "demo@upi" } });
    expect(init.body.intelligence?.riskLevel).toBeDefined();
    expect(JSON.stringify(init.body)).not.toContain("411111");
    expect(JSON.stringify(init.body)).not.toMatch(/1234/);
  });
});