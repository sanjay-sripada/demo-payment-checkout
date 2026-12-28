import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/index.js";

describe("API documentation", () => {
  it("serves OpenAPI JSON", async () => {
    const res = await request(app).get("/api/openapi.json");
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\.0/);
    expect(res.body.paths["/payments"]).toBeDefined();
    expect(res.body.paths["/checkouts"]).toBeDefined();
  });

  it("serves Swagger UI", async () => {
    const res = await request(app).get("/api/docs/");
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/swagger/i);
  });
});