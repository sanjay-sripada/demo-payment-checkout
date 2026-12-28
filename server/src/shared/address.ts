import type { ShippingAddress } from "./types.js";

export function validateShippingAddress(input: ShippingAddress): string | null {
  const fullName = input.fullName.trim();
  if (fullName.length < 2 || fullName.length > 80) {
    return "Enter a valid full name";
  }
  const phone = input.phone.replace(/\s/g, "");
  if (!/^[6-9]\d{9}$/.test(phone)) {
    return "Enter a valid 10-digit mobile number";
  }
  const line1 = input.line1.trim();
  if (line1.length < 5 || line1.length > 120) {
    return "Enter a valid address line";
  }
  if (input.line2 && input.line2.trim().length > 120) {
    return "Address line 2 is too long";
  }
  const city = input.city.trim();
  const state = input.state.trim();
  if (city.length < 2 || state.length < 2) {
    return "Enter city and state";
  }
  const pinCode = input.pinCode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(pinCode)) {
    return "Enter a valid 6-digit PIN code";
  }
  return null;
}

export function normalizeShippingAddress(input: ShippingAddress): ShippingAddress {
  return {
    fullName: input.fullName.trim(),
    phone: input.phone.replace(/\s/g, ""),
    line1: input.line1.trim(),
    line2: input.line2?.trim() || undefined,
    city: input.city.trim(),
    state: input.state.trim(),
    pinCode: input.pinCode.replace(/\s/g, ""),
  };
}

export function formatShippingSummary(address: ShippingAddress): string {
  return `${address.city}, ${address.pinCode}`;
}