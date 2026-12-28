import { detectCardBrand, normalizePan, normalizeVpa } from "./validation.js";
import type { CardInstrumentInput, MaskedInstrument, UpiInstrumentInput } from "./types.js";

export function maskCardInstrument(card: CardInstrumentInput): MaskedInstrument {
  const pan = normalizePan(card.pan);
  return {
    method: "CARD",
    brand: detectCardBrand(pan),
    last4: pan.slice(-4),
    expiryMonth: card.expiryMonth.padStart(2, "0"),
    expiryYear: card.expiryYear.length === 2 ? card.expiryYear : card.expiryYear.slice(-2),
  };
}

export function maskVpaInstrument(upi: UpiInstrumentInput): MaskedInstrument {
  const vpa = normalizeVpa(upi.vpa);
  const [user, handle] = vpa.split("@");
  const maskedUser =
    user.length <= 1 ? "*" : user[0] + "***";
  return {
    method: "UPI",
    maskedVpa: `${maskedUser}@${handle}`,
  };
}