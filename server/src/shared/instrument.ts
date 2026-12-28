import type { InitiateInstrument, MaskedInstrument } from "./types.js";
import { maskCardInstrument, maskVpaInstrument } from "./masking.js";
import { validateCard, validateVpa, normalizePan, normalizeVpa } from "./validation.js";

function maskEmail(email: string): string {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  const u = user.length <= 1 ? "*" : `${user[0]}***`;
  return `${u}@${domain}`;
}

export function resolveInstrumentKey(instrument: InitiateInstrument): string {
  switch (instrument.method) {
    case "CARD":
      return normalizePan(instrument.card.pan);
    case "UPI":
      return normalizeVpa(instrument.upi.vpa);
    case "WALLET":
      return instrument.wallet.mobile.replace(/\s/g, "");
    case "NETBANKING":
      return instrument.netbanking.bankCode.trim().toUpperCase();
    case "EMI":
      return String(instrument.emi.tenureMonths);
    case "PAY_LATER":
      return instrument.payLater.provider.trim().toUpperCase();
    case "AMAZON_PAY":
      return instrument.amazonPay.loginId.trim().toLowerCase();
    case "APPLE_PAY":
      return instrument.applePay.deviceId.trim().toLowerCase();
    case "PAYPAL":
      return instrument.paypal.email.trim().toLowerCase();
  }
}

export function maskInstrument(instrument: InitiateInstrument): MaskedInstrument {
  switch (instrument.method) {
    case "CARD":
      return maskCardInstrument(instrument.card);
    case "UPI":
      return maskVpaInstrument(instrument.upi);
    case "WALLET": {
      const m = instrument.wallet.mobile.replace(/\s/g, "");
      return { method: "WALLET", displayLabel: `Wallet ••••${m.slice(-4)}` };
    }
    case "NETBANKING":
      return {
        method: "NETBANKING",
        displayLabel: `${instrument.netbanking.bankCode.toUpperCase()} NetBanking`,
      };
    case "EMI":
      return { method: "EMI", displayLabel: `${instrument.emi.tenureMonths}-month EMI` };
    case "PAY_LATER":
      return {
        method: "PAY_LATER",
        displayLabel: instrument.payLater.provider.toUpperCase(),
      };
    case "AMAZON_PAY":
      return { method: "AMAZON_PAY", displayLabel: maskEmail(instrument.amazonPay.loginId) };
    case "APPLE_PAY":
      return { method: "APPLE_PAY", displayLabel: "Apple Pay" };
    case "PAYPAL":
      return { method: "PAYPAL", displayLabel: maskEmail(instrument.paypal.email) };
  }
}

export function validateInitiateInstrument(instrument: InitiateInstrument): string | null {
  switch (instrument.method) {
    case "CARD":
      return validateCard(instrument.card);
    case "UPI":
      return validateVpa(instrument.upi.vpa);
    case "WALLET": {
      const m = instrument.wallet.mobile.replace(/\s/g, "");
      if (!/^[6-9]\d{9}$/.test(m)) return "Enter wallet mobile number";
      return null;
    }
    case "NETBANKING":
      if (!/^[A-Za-z0-9][A-Za-z0-9_-]{1,15}$/.test(instrument.netbanking.bankCode.trim())) {
        return "Select a valid bank";
      }
      return null;
    case "EMI":
      if (![3, 6, 9, 12].includes(instrument.emi.tenureMonths)) {
        return "Select EMI tenure";
      }
      return null;
    case "PAY_LATER":
      if (!instrument.payLater.provider.trim()) return "Select pay later provider";
      return null;
    case "AMAZON_PAY":
      if (!instrument.amazonPay.loginId.includes("@")) return "Enter Amazon login email";
      return null;
    case "APPLE_PAY":
      if (instrument.applePay.deviceId.trim().length < 4) return "Confirm Apple Pay device";
      return null;
    case "PAYPAL":
      if (!instrument.paypal.email.includes("@")) return "Enter PayPal email";
      return null;
  }
}