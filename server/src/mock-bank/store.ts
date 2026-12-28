import { randomInt } from "node:crypto";
import { v4 as uuidv4 } from "uuid";
import {
  CHALLENGE_TTL_MS,
  MAX_AUTH_ATTEMPTS,
  type ChallengeType,
} from "../shared/types.js";
import type { PaymentMethod } from "../shared/payment-methods.js";
import { usesOtpChallenge } from "../shared/payment-methods.js";
import { verifyMpin } from "../shared/mpin.js";
import { SEEDED_ACCOUNTS, type BankAccount, providerAccountKey } from "./accounts.js";
import { normalizePan, normalizeVpa } from "../shared/validation.js";

export type AuthFailureReason = "INVALID_SECRET" | "UNKNOWN_INSTRUMENT";

export interface BankChallenge {
  id: string;
  paymentId: string;
  type: ChallengeType;
  instrumentKey: string;
  method: PaymentMethod;
  otp: string | null;
  expiresAt: Date;
  attempts: number;
  locked: boolean;
  amountPaise: number;
}

export class MockBankStore {
  private accounts = new Map<string, BankAccount>();
  private challenges = new Map<string, BankChallenge>();

  constructor() {
    this.reset();
  }

  reset(): void {
    this.accounts.clear();
    this.challenges.clear();
    for (const acc of SEEDED_ACCOUNTS) {
      if (acc.type === "CARD") {
        this.accounts.set(acc.pan, acc);
      } else if (acc.type === "UPI") {
        this.accounts.set(acc.vpa, acc);
      } else {
        this.accounts.set(providerAccountKey(acc.method, acc.key), acc);
      }
    }
  }

  private lookupAccount(method: PaymentMethod, instrumentKey: string): BankAccount | undefined {
    if (method === "CARD") {
      return this.accounts.get(normalizePan(instrumentKey));
    }
    if (method === "UPI") {
      return this.accounts.get(normalizeVpa(instrumentKey));
    }
    return this.accounts.get(providerAccountKey(method, instrumentKey));
  }

  startChallenge(params: {
    paymentId: string;
    method: PaymentMethod;
    instrumentKey: string;
    amountPaise: number;
  }): { challengeId: string; type: ChallengeType; expiresAt: string } {
    const account = this.lookupAccount(params.method, params.instrumentKey);
    if (!account) {
      throw new MockBankError("UNKNOWN_INSTRUMENT");
    }

    const id = uuidv4();
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
    const type: ChallengeType = usesOtpChallenge(params.method) ? "OTP" : "MPIN";
    const otp = type === "OTP" ? String(randomInt(100_000, 1_000_000)) : null;

    const challenge: BankChallenge = {
      id,
      paymentId: params.paymentId,
      type,
      instrumentKey: params.instrumentKey,
      method: params.method,
      otp,
      expiresAt,
      attempts: 0,
      locked: false,
      amountPaise: params.amountPaise,
    };
    this.challenges.set(id, challenge);
    return {
      challengeId: id,
      type: challenge.type,
      expiresAt: expiresAt.toISOString(),
    };
  }

  getOtpForDemo(paymentId: string): { message: string; otp: string | null } | null {
    for (const c of this.challenges.values()) {
      if (c.paymentId === paymentId && c.type === "OTP" && c.otp && !c.locked) {
        if (c.expiresAt.getTime() < Date.now()) return null;
        return {
          message: "DEMO ONLY: Simulates SMS/app OTP delivery—not for production.",
          otp: c.otp,
        };
      }
    }
    return null;
  }

  authenticate(params: {
    challengeId: string;
    secret: string;
  }):
    | { ok: true }
    | {
        ok: false;
        reason: AuthFailureReason | "EXPIRED" | "LOCKED" | "INSUFFICIENT_FUNDS";
        attempts: number;
      } {
    const challenge = this.challenges.get(params.challengeId);
    if (!challenge) {
      return { ok: false, reason: "INVALID_SECRET", attempts: MAX_AUTH_ATTEMPTS };
    }
    if (challenge.expiresAt.getTime() < Date.now()) {
      challenge.otp = null;
      return { ok: false, reason: "EXPIRED", attempts: challenge.attempts };
    }
    if (challenge.locked || challenge.attempts >= MAX_AUTH_ATTEMPTS) {
      return { ok: false, reason: "LOCKED", attempts: challenge.attempts };
    }

    const account = this.lookupAccount(challenge.method, challenge.instrumentKey);
    if (!account) {
      return { ok: false, reason: "UNKNOWN_INSTRUMENT", attempts: challenge.attempts };
    }

    let authOk = false;
    if (challenge.type === "OTP" && challenge.otp) {
      authOk = challenge.otp === params.secret.trim();
    } else if (challenge.type === "MPIN" && account.type === "UPI") {
      authOk = verifyMpin(params.secret.trim(), account.mpinSaltHex, account.mpinHashHex);
    }

    if (!authOk) {
      challenge.attempts += 1;
      if (challenge.attempts >= MAX_AUTH_ATTEMPTS) {
        challenge.locked = true;
        challenge.otp = null;
        return { ok: false, reason: "LOCKED", attempts: challenge.attempts };
      }
      return { ok: false, reason: "INVALID_SECRET", attempts: challenge.attempts };
    }

    if (account.balancePaise < challenge.amountPaise) {
      challenge.otp = null;
      return { ok: false, reason: "INSUFFICIENT_FUNDS", attempts: challenge.attempts };
    }

    account.balancePaise -= challenge.amountPaise;
    challenge.otp = null;
    return { ok: true };
  }

  forceExpireChallenge(challengeId: string): void {
    const c = this.challenges.get(challengeId);
    if (c) {
      c.expiresAt = new Date(Date.now() - 1000);
      c.otp = null;
    }
  }

  clearChallengeOtp(challengeId: string): void {
    const c = this.challenges.get(challengeId);
    if (c) c.otp = null;
  }

  invalidateChallenge(challengeId: string): void {
    const c = this.challenges.get(challengeId);
    if (c) {
      c.locked = true;
      c.otp = null;
    }
  }
}

export class MockBankError extends Error {
  constructor(public code: "UNKNOWN_INSTRUMENT") {
    super(code);
  }
}

export const mockBankStore = new MockBankStore();