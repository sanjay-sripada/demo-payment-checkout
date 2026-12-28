import { createHash } from "node:crypto";
import type { PaymentMethod } from "../shared/payment-methods.js";

export interface CardAccount {
  type: "CARD";
  pan: string;
  balancePaise: number;
}

export interface UpiAccount {
  type: "UPI";
  vpa: string;
  mpinHash: string;
  balancePaise: number;
}

export interface ProviderAccount {
  type: "PROVIDER";
  method: Exclude<PaymentMethod, "CARD" | "UPI">;
  key: string;
  balancePaise: number;
}

export type BankAccount = CardAccount | UpiAccount | ProviderAccount;

export function hashMpin(mpin: string): string {
  return createHash("sha256").update(`demo-salt:${mpin}`).digest("hex");
}

export function providerAccountKey(method: ProviderAccount["method"], key: string): string {
  return `${method}:${key}`;
}

/** Synthetic test accounts only — not real credentials. */
export const SEEDED_ACCOUNTS: BankAccount[] = [
  { type: "CARD", pan: "4111111111111111", balancePaise: 1_000_000 },
  { type: "CARD", pan: "4000000000000002", balancePaise: 100 },
  { type: "UPI", vpa: "demo@upi", mpinHash: hashMpin("1234"), balancePaise: 1_000_000 },
  { type: "UPI", vpa: "broke@upi", mpinHash: hashMpin("1234"), balancePaise: 100 },
  { type: "PROVIDER", method: "WALLET", key: "9876543210", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "NETBANKING", key: "HDFC", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "NETBANKING", key: "ICICI", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "EMI", key: "12", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "EMI", key: "6", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "PAY_LATER", key: "SIMPL", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "PAY_LATER", key: "LAZYPAY", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "AMAZON_PAY", key: "demo@amazon.com", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "APPLE_PAY", key: "iphone-demo", balancePaise: 1_000_000 },
  { type: "PROVIDER", method: "PAYPAL", key: "demo@paypal.com", balancePaise: 1_000_000 },
];