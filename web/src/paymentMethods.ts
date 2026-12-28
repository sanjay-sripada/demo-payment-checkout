export type CheckoutPayMethod =
  | "CARD"
  | "UPI"
  | "WALLET"
  | "EMI"
  | "NETBANKING"
  | "PAY_LATER"
  | "PAYPAL"
  | "APPLE_PAY"
  | "AMAZON_PAY";

export interface PaymentMethodOption {
  id: CheckoutPayMethod;
  label: string;
  subtitle: string;
  icon: string;
  live: boolean;
}

export const AI_PAY_METHODS: PaymentMethodOption[] = [
  { id: "UPI", label: "UPI", subtitle: "GPay, PhonePe, Paytm", icon: "⚡", live: true },
  { id: "CARD", label: "Cards", subtitle: "Debit / credit", icon: "💳", live: true },
  { id: "WALLET", label: "Wallets", subtitle: "AI Pay wallet", icon: "👛", live: true },
  { id: "NETBANKING", label: "Net banking", subtitle: "HDFC, ICICI & more", icon: "🏦", live: true },
  { id: "EMI", label: "EMI", subtitle: "Card EMI plans", icon: "📅", live: true },
  { id: "PAY_LATER", label: "Pay later", subtitle: "Simpl, LazyPay", icon: "⏳", live: true },
  { id: "AMAZON_PAY", label: "Amazon Pay", subtitle: "Amazon wallet", icon: "📦", live: true },
  { id: "APPLE_PAY", label: "Apple Pay", subtitle: "Tokenized card", icon: "", live: true },
  { id: "PAYPAL", label: "PayPal", subtitle: "International", icon: "🅿️", live: true },
];

export function isLivePayMethod(_id: CheckoutPayMethod): boolean {
  return true;
}

export function usesOtpChallenge(method: CheckoutPayMethod): boolean {
  return method !== "UPI";
}