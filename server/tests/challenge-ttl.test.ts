import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { resetAllStores } from "../src/payments/service.js";
import { mockBankStore } from "../src/mock-bank/store.js";
import { CHALLENGE_TTL_MS } from "../src/shared/types.js";

describe("challenge TTL", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetAllStores();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("uses a 5 minute challenge window", () => {
    expect(CHALLENGE_TTL_MS).toBe(5 * 60 * 1000);
    const started = mockBankStore.startChallenge({
      paymentId: "pay-test-1",
      method: "UPI",
      instrumentKey: "demo@upi",
      amountPaise: 249_900,
    });
    const expiresMs = new Date(started.expiresAt).getTime();
    expect(expiresMs - Date.now()).toBe(5 * 60 * 1000);
  });

  it("rejects authentication after the TTL elapses", () => {
    const started = mockBankStore.startChallenge({
      paymentId: "pay-test-2",
      method: "UPI",
      instrumentKey: "demo@upi",
      amountPaise: 249_900,
    });
    vi.advanceTimersByTime(CHALLENGE_TTL_MS + 1_000);
    const result = mockBankStore.authenticate({
      challengeId: started.challengeId,
      secret: "1234",
    });
    expect(result.ok).toBe(false);
    expect(result.reason).toBe("EXPIRED");
  });
});