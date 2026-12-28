import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { resetAllStores } from "../src/payments/service.js";

const validAddress = {
  fullName: "Asha Kumar",
  phone: "9876543210",
  line1: "42 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  pinCode: "560034",
};

describe("demo mode", () => {
  const prev = process.env.DEMO_MODE;

  beforeEach(() => {
    resetAllStores();
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = prev;
  });

  it("blocks demo inbox when DEMO_MODE is off", async () => {
    process.env.DEMO_MODE = "false";
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    await request(app).put(`/api/checkouts/${id}/shipping`).send(validAddress);
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "demo-off-inbox")
      .send({
        checkoutId: id,
        method: "CARD",
        card: { pan: "4111111111111111", expiryMonth: "12", expiryYear: "30", cvv: "123" },
      });
    const inbox = await request(app).get(`/api/demo/inbox?paymentId=${init.body.payment.id}`);
    expect(inbox.status).toBe(403);
  });
});

describe("public checkout responses", () => {
  beforeEach(() => resetAllStores());

  it("does not expose street address on GET checkout", async () => {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    await request(app).put(`/api/checkouts/${id}/shipping`).send(validAddress);
    const get = await request(app).get(`/api/checkouts/${id}`);
    expect(get.body.checkout.shippingReady).toBe(true);
    expect(get.body.checkout.shippingSummary?.city).toBe("Bengaluru");
    expect(JSON.stringify(get.body)).not.toContain("MG Road");
    expect(get.body.checkout.shippingAddress).toBeUndefined();
  });
});