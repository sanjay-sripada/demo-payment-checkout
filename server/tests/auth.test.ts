import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";
import { resetAllStores } from "../src/payments/service.js";

const TEST_KEY = "test-merchant-api-key-99";

describe("merchant API auth", () => {
  const prev = process.env.MERCHANT_API_KEY;

  beforeEach(() => {
    resetAllStores();
    process.env.MERCHANT_API_KEY = TEST_KEY;
  });

  afterEach(() => {
    if (prev === undefined) delete process.env.MERCHANT_API_KEY;
    else process.env.MERCHANT_API_KEY = prev;
  });

  it("rejects checkout without credentials", async () => {
    const res = await request(app).post("/api/checkouts").send();
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("allows checkout with Bearer token", async () => {
    const res = await request(app)
      .post("/api/checkouts")
      .set("Authorization", `Bearer ${TEST_KEY}`)
      .send();
    expect(res.status).toBe(201);
  });

  it("allows checkout with X-Merchant-Api-Key", async () => {
    const res = await request(app)
      .post("/api/checkouts")
      .set("X-Merchant-Api-Key", TEST_KEY)
      .send();
    expect(res.status).toBe(201);
  });

  it("allows OpenAPI and Swagger without credentials", async () => {
    expect((await request(app).get("/api/openapi.json")).status).toBe(200);
    expect((await request(app).get("/api/docs/")).status).toBe(200);
  });
});