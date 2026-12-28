import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { resetAllStores } from "../src/payments/service.js";
import { validateShippingAddress } from "../src/shared/address.js";

const validAddress = {
  fullName: "Asha Kumar",
  phone: "9876543210",
  line1: "42 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  pinCode: "560034",
};

beforeEach(() => {
  process.env.VITEST = "true";
  resetAllStores();
});

describe("shipping address", () => {
  it("validates Indian phone and PIN", () => {
    expect(validateShippingAddress(validAddress)).toBeNull();
    expect(
      validateShippingAddress({ ...validAddress, phone: "1234567890" }),
    ).not.toBeNull();
    expect(validateShippingAddress({ ...validAddress, pinCode: "5600" })).not.toBeNull();
  });

  it("saves address on checkout", async () => {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    const res = await request(app).put(`/api/checkouts/${id}/shipping`).send(validAddress);
    expect(res.status).toBe(200);
    expect(res.body.checkout.shippingReady).toBe(true);
    expect(res.body.checkout.shippingSummary?.city).toBe("Bengaluru");
    expect(res.body.checkout.shippingAddress).toBeUndefined();
  });

  it("rejects payment without shipping address", async () => {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    const res = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "no-address-01")
      .send({
        checkoutId: id,
        method: "UPI",
        upi: { vpa: "demo@upi" },
      });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/address/i);
  });

  it("completes wallet payment with OTP", async () => {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    await request(app).put(`/api/checkouts/${id}/shipping`).send(validAddress);
    const init = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "wallet-live-01")
      .send({
        checkoutId: id,
        method: "WALLET",
        wallet: { mobile: "9876543210" },
      });
    expect(init.status).toBe(201);
    const inbox = await request(app).get(`/api/demo/inbox?paymentId=${init.body.payment.id}`);
    const confirm = await request(app)
      .post(`/api/payments/${init.body.payment.id}/confirm`)
      .send({ otp: inbox.body.otp });
    expect(confirm.body.payment.status).toBe("SUCCESS");
  });

  it("allows payment after address is saved", async () => {
    const create = await request(app).post("/api/checkouts").send();
    const id = create.body.checkout.id;
    await request(app).put(`/api/checkouts/${id}/shipping`).send(validAddress);
    const res = await request(app)
      .post("/api/payments")
      .set("Idempotency-Key", "with-address-1")
      .send({
        checkoutId: id,
        method: "UPI",
        upi: { vpa: "demo@upi" },
      });
    expect(res.status).toBe(201);
    expect(res.body.payment.status).toBe("CHALLENGE_PENDING");
  });
});