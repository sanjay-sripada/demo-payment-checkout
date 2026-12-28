import { describe, it, expect } from "vitest";
import { verifyMpin } from "../src/shared/mpin.js";
import { SEEDED_ACCOUNTS } from "../src/mock-bank/accounts.js";

describe("MPIN scrypt", () => {
  it("verifies demo UPI MPIN against seeded hash", () => {
    const demo = SEEDED_ACCOUNTS.find((a) => a.type === "UPI" && a.vpa === "demo@upi");
    expect(demo && demo.type === "UPI").toBe(true);
    if (!demo || demo.type !== "UPI") return;
    expect(verifyMpin("1234", demo.mpinSaltHex, demo.mpinHashHex)).toBe(true);
    expect(verifyMpin("9999", demo.mpinSaltHex, demo.mpinHashHex)).toBe(false);
  });
});