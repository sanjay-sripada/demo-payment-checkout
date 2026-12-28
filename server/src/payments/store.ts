import type { CheckoutRecord, PaymentRecord } from "../shared/types.js";

export type IdempotencyRecord = {
  paymentId: string;
  fingerprint: string;
};

export class MerchantStore {
  checkouts = new Map<string, CheckoutRecord>();
  payments = new Map<string, PaymentRecord>();
  idempotencyIndex = new Map<string, IdempotencyRecord>();

  reset(): void {
    this.checkouts.clear();
    this.payments.clear();
    this.idempotencyIndex.clear();
  }
}

export const merchantStore = new MerchantStore();