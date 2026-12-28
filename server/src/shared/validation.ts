import type { CardInstrumentInput, UpiInstrumentInput } from "./types.js";

export function luhnCheck(pan: string): boolean {
  let sum = 0;
  let alternate = false;
  for (let i = pan.length - 1; i >= 0; i--) {
    let n = parseInt(pan[i], 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export function normalizePan(pan: string): string {
  return pan.replace(/\s/g, "");
}

export function validateCard(card: CardInstrumentInput): string | null {
  const pan = normalizePan(card.pan);
  if (!/^\d{13,19}$/.test(pan)) {
    return "Invalid card number format";
  }
  if (!luhnCheck(pan)) {
    return "Invalid card number";
  }
  const month = parseInt(card.expiryMonth, 10);
  const year = parseInt(card.expiryYear, 10);
  if (month < 1 || month > 12) {
    return "Invalid expiry month";
  }
  const fullYear = year < 100 ? 2000 + year : year;
  const now = new Date();
  const expEnd = new Date(fullYear, month, 0, 23, 59, 59);
  if (expEnd < now) {
    return "Card has expired";
  }
  if (!/^\d{3,4}$/.test(card.cvv)) {
    return "Invalid CVV";
  }
  return null;
}

export function validateVpa(vpa: string): string | null {
  const normalized = vpa.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,256}@[a-z0-9.-]{2,64}$/i.test(normalized)) {
    return "Invalid UPI VPA";
  }
  return null;
}

export function normalizeVpa(vpa: string): string {
  return vpa.trim().toLowerCase();
}

export function detectCardBrand(pan: string): string {
  if (pan.startsWith("4")) return "Visa";
  if (pan.startsWith("5")) return "Mastercard";
  if (pan.startsWith("6")) return "Discover";
  return "Card";
}