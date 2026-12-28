import type { InitiateInstrument } from "../shared/types.js";
import { isPaymentMethod } from "../shared/payment-methods.js";

export function parseInitiateInstrument(
  method: string,
  body: Record<string, unknown>,
): InitiateInstrument | { error: string } {
  if (!isPaymentMethod(method)) {
    return { error: "Invalid payment method" };
  }

  switch (method) {
    case "CARD": {
      const card = body.card as
        | { pan: string; expiryMonth: string; expiryYear: string; cvv: string }
        | undefined;
      if (!card) return { error: "Card details required" };
      return { method: "CARD", card };
    }
    case "UPI": {
      const upi = body.upi as { vpa?: string };
      if (!upi?.vpa) return { error: "UPI VPA required" };
      return { method: "UPI", upi: { vpa: upi.vpa } };
    }
    case "WALLET": {
      const wallet = body.wallet as { mobile?: string };
      if (!wallet?.mobile) return { error: "Wallet mobile required" };
      return { method: "WALLET", wallet: { mobile: wallet.mobile } };
    }
    case "NETBANKING": {
      const netbanking = body.netbanking as { bankCode?: string };
      if (!netbanking?.bankCode) return { error: "Bank selection required" };
      return { method: "NETBANKING", netbanking: { bankCode: netbanking.bankCode } };
    }
    case "EMI": {
      const emi = body.emi as { tenureMonths?: number };
      if (!emi?.tenureMonths) return { error: "EMI tenure required" };
      return { method: "EMI", emi: { tenureMonths: Number(emi.tenureMonths) } };
    }
    case "PAY_LATER": {
      const payLater = body.payLater as { provider?: string };
      if (!payLater?.provider) return { error: "Pay later provider required" };
      return { method: "PAY_LATER", payLater: { provider: payLater.provider } };
    }
    case "AMAZON_PAY": {
      const amazonPay = body.amazonPay as { loginId?: string };
      if (!amazonPay?.loginId) return { error: "Amazon Pay login required" };
      return { method: "AMAZON_PAY", amazonPay: { loginId: amazonPay.loginId } };
    }
    case "APPLE_PAY": {
      const applePay = body.applePay as { deviceId?: string };
      if (!applePay?.deviceId) return { error: "Apple Pay device required" };
      return { method: "APPLE_PAY", applePay: { deviceId: applePay.deviceId } };
    }
    case "PAYPAL": {
      const paypal = body.paypal as { email?: string };
      if (!paypal?.email) return { error: "PayPal email required" };
      return { method: "PAYPAL", paypal: { email: paypal.email } };
    }
  }
}