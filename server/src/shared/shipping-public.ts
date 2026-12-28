import type { ShippingAddress } from "./types.js";

export function publicShippingSummary(address: ShippingAddress) {
  const phone = address.phone.replace(/\s/g, "");
  return {
    fullName: address.fullName,
    city: address.city,
    state: address.state,
    pinCode: address.pinCode,
    phoneMasked: phone.length >= 4 ? `••••${phone.slice(-4)}` : "••••",
    hasLine2: Boolean(address.line2?.trim()),
  };
}