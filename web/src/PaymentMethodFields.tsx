import type { CheckoutPayMethod } from "./paymentMethods";

export interface PayFormState {
  pan: string;
  expiryMonth: string;
  expiryYear: string;
  cvv: string;
  vpa: string;
  walletMobile: string;
  bankCode: string;
  emiMonths: number;
  payLaterProvider: string;
  amazonLogin: string;
  appleDevice: string;
  paypalEmail: string;
}

export function buildPaymentPayload(
  method: CheckoutPayMethod,
  form: PayFormState,
): Record<string, unknown> {
  switch (method) {
    case "CARD":
      return {
        card: {
          pan: form.pan,
          expiryMonth: form.expiryMonth,
          expiryYear: form.expiryYear,
          cvv: form.cvv,
        },
      };
    case "UPI":
      return { upi: { vpa: form.vpa } };
    case "WALLET":
      return { wallet: { mobile: form.walletMobile } };
    case "NETBANKING":
      return { netbanking: { bankCode: form.bankCode } };
    case "EMI":
      return { emi: { tenureMonths: form.emiMonths } };
    case "PAY_LATER":
      return { payLater: { provider: form.payLaterProvider } };
    case "AMAZON_PAY":
      return { amazonPay: { loginId: form.amazonLogin } };
    case "APPLE_PAY":
      return { applePay: { deviceId: form.appleDevice } };
    case "PAYPAL":
      return { paypal: { email: form.paypalEmail } };
  }
}

type Props = {
  method: CheckoutPayMethod;
  form: PayFormState;
  onChange: (next: PayFormState) => void;
};

export function PaymentMethodFields({ method, form, onChange }: Props) {
  const set = (patch: Partial<PayFormState>) => onChange({ ...form, ...patch });

  switch (method) {
    case "CARD":
      return (
        <>
          <div className="field">
            <label htmlFor="pan">Card number</label>
            <input
              id="pan"
              value={form.pan}
              onChange={(e) => set({ pan: e.target.value })}
              inputMode="numeric"
              autoComplete="off"
            />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="exp-m">MM</label>
              <input id="exp-m" value={form.expiryMonth} onChange={(e) => set({ expiryMonth: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="exp-y">YY</label>
              <input id="exp-y" value={form.expiryYear} onChange={(e) => set({ expiryYear: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cvv">CVV</label>
              <input id="cvv" value={form.cvv} onChange={(e) => set({ cvv: e.target.value })} inputMode="numeric" />
            </div>
          </div>
        </>
      );
    case "UPI":
      return (
        <div className="field">
          <label htmlFor="vpa">UPI ID (VPA)</label>
          <input id="vpa" value={form.vpa} onChange={(e) => set({ vpa: e.target.value })} />
          <p className="hint">MPIN is entered on the next step (demo simulates your UPI app).</p>
        </div>
      );
    case "WALLET":
      return (
        <div className="field">
          <label htmlFor="wallet-m">AI Pay wallet mobile</label>
          <input
            id="wallet-m"
            value={form.walletMobile}
            onChange={(e) => set({ walletMobile: e.target.value })}
            inputMode="tel"
          />
          <p className="hint">Demo wallet: 9876543210</p>
        </div>
      );
    case "NETBANKING":
      return (
        <div className="field">
          <label htmlFor="bank">Bank</label>
          <select
            id="bank"
            value={form.bankCode}
            onChange={(e) => set({ bankCode: e.target.value })}
            className="select-input"
          >
            <option value="HDFC">HDFC Bank</option>
            <option value="ICICI">ICICI Bank</option>
          </select>
        </div>
      );
    case "EMI":
      return (
        <div className="field">
          <label htmlFor="emi">EMI tenure</label>
          <select
            id="emi"
            value={form.emiMonths}
            onChange={(e) => set({ emiMonths: Number(e.target.value) })}
            className="select-input"
          >
            <option value={6}>6 months</option>
            <option value={12}>12 months</option>
          </select>
        </div>
      );
    case "PAY_LATER":
      return (
        <div className="field">
          <label htmlFor="bnpl">Pay later partner</label>
          <select
            id="bnpl"
            value={form.payLaterProvider}
            onChange={(e) => set({ payLaterProvider: e.target.value })}
            className="select-input"
          >
            <option value="SIMPL">Simpl</option>
            <option value="LAZYPAY">LazyPay</option>
          </select>
        </div>
      );
    case "AMAZON_PAY":
      return (
        <div className="field">
          <label htmlFor="amazon">Amazon account email</label>
          <input
            id="amazon"
            value={form.amazonLogin}
            onChange={(e) => set({ amazonLogin: e.target.value })}
          />
          <p className="hint">Demo: demo@amazon.com</p>
        </div>
      );
    case "APPLE_PAY":
      return (
        <div className="field">
          <label htmlFor="apple">Device ID</label>
          <input id="apple" value={form.appleDevice} onChange={(e) => set({ appleDevice: e.target.value })} />
          <p className="hint">Demo: iphone-demo</p>
        </div>
      );
    case "PAYPAL":
      return (
        <div className="field">
          <label htmlFor="paypal">PayPal email</label>
          <input id="paypal" value={form.paypalEmail} onChange={(e) => set({ paypalEmail: e.target.value })} />
          <p className="hint">Demo: demo@paypal.com</p>
        </div>
      );
  }
}