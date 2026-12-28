import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  confirmPayment,
  createCheckout,
  fetchDemoOtp,
  fetchPayment,
  formatInr,
  initiateAiPayPayment,
  saveShippingAddress,
  type Checkout,
  type Payment,
  type ShippingAddress,
} from "./api";
import { productEmoji } from "./productVisuals";
import { AI_PAY_METHODS, usesOtpChallenge, type CheckoutPayMethod } from "./paymentMethods";
import {
  buildPaymentPayload,
  PaymentMethodFields,
  type PayFormState,
} from "./PaymentMethodFields";
import { AiPayAssistant } from "./AiPayAssistant";
import { ChallengeTimer } from "./ChallengeTimer";
import { useChallengeCountdown } from "./useChallengeCountdown";
import { applyTheme, getInitialTheme, type ThemeMode } from "./theme";

type Step = "loading" | "cart" | "address" | "pay" | "challenge" | "result";

const STEPS = [
  { key: "cart", label: "Review" },
  { key: "address", label: "Address" },
  { key: "pay", label: "AI Pay" },
  { key: "challenge", label: "Verify" },
  { key: "result", label: "Done" },
] as const;

const DEMO_SHIPPING: ShippingAddress = {
  fullName: "Asha Kumar",
  phone: "9876543210",
  line1: "42, MG Road, Koramangala",
  line2: "Near Metro Pillar 12",
  city: "Bengaluru",
  state: "Karnataka",
  pinCode: "560034",
};

function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function stepIndex(step: Step): number {
  if (step === "loading") return 0;
  const map: Record<Step, number> = {
    loading: 0,
    cart: 0,
    address: 1,
    pay: 2,
    challenge: 3,
    result: 4,
  };
  return map[step];
}

export function App() {
  const [step, setStep] = useState<Step>("loading");
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [method, setMethod] = useState<CheckoutPayMethod>("UPI");
  const [payment, setPayment] = useState<Payment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [demoOtp, setDemoOtp] = useState<string | null>(null);

  const [payForm, setPayForm] = useState<PayFormState>({
    pan: "4111111111111111",
    expiryMonth: "12",
    expiryYear: "30",
    cvv: "123",
    vpa: "demo@upi",
    walletMobile: "9876543210",
    bankCode: "HDFC",
    emiMonths: 12,
    payLaterProvider: "SIMPL",
    amazonLogin: "demo@amazon.com",
    appleDevice: "iphone-demo",
    paypalEmail: "demo@paypal.com",
  });
  const [otp, setOtp] = useState("");
  const [mpin, setMpin] = useState("");
  const [shipping, setShipping] = useState<ShippingAddress>({ ...DEMO_SHIPPING });
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());
  const [assistantOpen, setAssistantOpen] = useState(false);
  const assistantToggleRef = useRef<HTMLButtonElement>(null);

  const loadCheckout = useCallback(async () => {
    setStep("loading");
    setError(null);
    setPayment(null);
    setOtp("");
    setMpin("");
    setDemoOtp(null);
    setShipping({ ...DEMO_SHIPPING });
    setMethod("UPI");
    setAssistantOpen(false);
    try {
      const c = await createCheckout();
      setCheckout(c);
      setStep("cart");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load checkout");
      setStep("cart");
    }
  }, []);

  useEffect(() => {
    void loadCheckout();
  }, [loadCheckout]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (step === "pay") setAssistantOpen(true);
    if (step === "challenge" || step === "result") setAssistantOpen(false);
  }, [step]);

  const refreshOtp = useCallback(async (paymentId: string) => {
    const code = await fetchDemoOtp(paymentId);
    setDemoOtp(code);
  }, []);

  const onSaveAddress = async () => {
    if (!checkout) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await saveShippingAddress(checkout.id, shipping);
      setCheckout({ ...updated, shippingAddress: shipping, shippingReady: true });
      setStep("pay");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save address");
    } finally {
      setBusy(false);
    }
  };

  const onPay = async () => {
    if (!checkout) return;
    if (!checkout.shippingReady && !checkout.shippingAddress) {
      setError("Please add a delivery address first");
      setStep("address");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const idempotencyKey = newIdempotencyKey();
      const p = await initiateAiPayPayment({
        checkoutId: checkout.id,
        idempotencyKey,
        method,
        body: buildPaymentPayload(method, payForm),
      });
      setPayment(p);
      if (p.status === "CHALLENGE_PENDING") {
        if (usesOtpChallenge(p.method)) await refreshOtp(p.id);
        setStep("challenge");
      } else {
        setStep("result");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment initiation failed");
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    if (!payment) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await confirmPayment(
        payment.id,
        payment.challenge?.type === "MPIN" ? { mpin } : { otp },
      );
      setPayment(updated);
      setStep("result");
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.message);
        if (e.payment) {
          setPayment(e.payment);
          if (e.payment.status === "FAILED" || e.payment.status === "EXPIRED") {
            setStep("result");
          }
        }
      } else {
        setError(e instanceof Error ? e.message : "Authentication failed");
      }
      if (payment.challenge?.type === "OTP") await refreshOtp(payment.id);
    } finally {
      setBusy(false);
    }
  };

  const activeStep = stepIndex(step);
  const displayAmount =
    payment?.amountPaise ?? checkout?.amountPaise ?? 0;
  const totalLabel = formatInr(displayAmount);

  const challengeExpiresAt =
    step === "challenge" ? payment?.challenge?.expiresAt : undefined;
  const challengeCountdown = useChallengeCountdown(challengeExpiresAt, step === "challenge");
  const challengeExpiryHandled = useRef<string | null>(null);

  useEffect(() => {
    if (step !== "challenge") challengeExpiryHandled.current = null;
  }, [step]);

  useEffect(() => {
    if (step !== "challenge" || !payment?.id || !challengeCountdown.isExpired) return;
    if (challengeExpiryHandled.current === payment.id) return;
    challengeExpiryHandled.current = payment.id;

    let cancelled = false;
    void (async () => {
      try {
        const updated = await fetchPayment(payment.id);
        if (!cancelled) setPayment(updated);
      } catch {
        if (!cancelled) {
          setPayment((prev) =>
            prev && prev.id === payment.id
              ? { ...prev, status: "EXPIRED", failureCode: "EXPIRED", challenge: null }
              : prev,
          );
        }
      }
      if (!cancelled) {
        setError(null);
        setStep("result");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [step, payment?.id, challengeCountdown.isExpired]);

  const toggleTheme = () => {
    setTheme((t) => (t === "light" ? "dark" : "light"));
  };

  const primary =
    step === "cart"
      ? { label: "Continue to delivery", onClick: () => setStep("address"), disabled: false }
      : step === "address"
        ? {
            label: busy ? "Saving…" : "Save & continue",
            onClick: () => void onSaveAddress(),
            disabled: busy,
          }
        : step === "pay" && checkout
          ? {
              label: busy ? "Processing…" : `Pay ${totalLabel}`,
              onClick: () => void onPay(),
              disabled: busy,
            }
          : step === "challenge"
            ? {
                label: challengeCountdown.isExpired
                  ? "Session expired"
                  : busy
                    ? "Verifying…"
                    : "Confirm with AI Pay",
                onClick: () => void onConfirm(),
                disabled: busy || challengeCountdown.isExpired,
              }
            : step === "result"
              ? {
                  label: "Start another checkout",
                  onClick: () => void loadCheckout(),
                  disabled: false,
                }
              : null;

  const pageTitle =
    step === "cart"
      ? "Review order"
      : step === "address"
        ? "Delivery"
        : step === "pay"
          ? "Checkout"
          : step === "challenge"
            ? "Verify payment"
            : step === "result"
              ? "Result"
              : "Checkout";

  return (
    <div className="page-layout">
      <div className="page-main">
        <div className="shell shell--checkout">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden>
            AI
          </div>
          <div>
            <h1>Indigo Lane</h1>
            <p>
              Payments powered by <strong>AI Pay</strong>
            </p>
          </div>
        </div>
        <div className="topbar-actions">
          <button type="button" className="theme-toggle" onClick={toggleTheme}>
            {theme === "light" ? "Dark mode" : "Light mode"}
          </button>
          <span className="demo-pill">Sandbox</span>
          {checkout && step !== "loading" && (
            <button
              ref={assistantToggleRef}
              type="button"
              className={`assistant-icon-btn ${assistantOpen ? "active" : ""}`}
              aria-expanded={assistantOpen}
              aria-controls="checkout-assistant"
              aria-label={assistantOpen ? "Close payment assistant" : "Open payment assistant"}
              title="AI Pay assistant"
              onClick={() => setAssistantOpen((open) => !open)}
            >
              <span className="assistant-icon-sparkle" aria-hidden>
                ✦
              </span>
              {step === "pay" && !assistantOpen && (
                <span className="assistant-icon-dot" aria-hidden />
              )}
            </button>
          )}
        </div>
      </header>

      {step !== "loading" && (
        <nav className="stepper" aria-label="Checkout progress">
          {STEPS.map((s, i) => (
            <StepItem
              key={s.key}
              index={i + 1}
              label={s.label}
              active={activeStep === i}
              done={activeStep > i}
            />
          ))}
        </nav>
      )}

      {step !== "loading" && <h2 className="shell-title">{pageTitle}</h2>}

      <div className="checkout-grid">
        <main className="checkout-main panel-column">
          {step === "loading" && (
            <section className="panel">
              <div className="loading-panel">
                <div className="spinner" aria-hidden />
                <p>Preparing your checkout…</p>
              </div>
            </section>
          )}

          {step === "cart" && !checkout && (
            <section className="panel" aria-labelledby="load-error-heading">
              <div className="panel-header">
                <h2 id="load-error-heading">Checkout unavailable</h2>
                <p>We could not start this order. Check that the API is running, then try again.</p>
              </div>
              {error && <CheckoutError title="Couldn't load checkout" message={error} />}
              <button type="button" className="btn btn-primary" onClick={() => void loadCheckout()}>
                Retry
              </button>
            </section>
          )}

          {step === "cart" && checkout && (
            <section className="panel" aria-labelledby="review-heading">
              <div className="panel-header">
                <h2 id="review-heading">Review your order</h2>
                <p>Confirm items and total before you pay.</p>
              </div>
              <ul className="cart-list">
                {checkout.items.map((item) => (
                  <li key={item.sku} className="cart-line">
                    <ProductThumb emoji={productEmoji(item.sku)} />
                    <div className="cart-line-body">
                      <span className="cart-line-name">{item.name}</span>
                      <span className="cart-line-meta">
                        Qty {item.quantity} · {formatInr(item.unitPricePaise)} each
                      </span>
                    </div>
                    <span className="cart-line-price">
                      {formatInr(item.unitPricePaise * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {step === "address" && checkout && (
            <section className="panel" aria-labelledby="address-heading">
              <button type="button" className="back-link" onClick={() => setStep("cart")}>
                ← Back to cart
              </button>
              <div className="panel-header">
                <h2 id="address-heading">Delivery address</h2>
                <p>Where should we ship your order? Details are validated on the server.</p>
              </div>
              {error && <CheckoutError title="Couldn't save address" message={error} />}
              <div className="field">
                <label htmlFor="ship-name">Full name</label>
                <input
                  id="ship-name"
                  value={shipping.fullName}
                  onChange={(e) => setShipping({ ...shipping, fullName: e.target.value })}
                  autoComplete="name"
                />
              </div>
              <div className="field">
                <label htmlFor="ship-phone">Mobile number</label>
                <input
                  id="ship-phone"
                  value={shipping.phone}
                  onChange={(e) => setShipping({ ...shipping, phone: e.target.value })}
                  inputMode="tel"
                  autoComplete="tel"
                />
              </div>
              <div className="field">
                <label htmlFor="ship-line1">Address line 1</label>
                <input
                  id="ship-line1"
                  value={shipping.line1}
                  onChange={(e) => setShipping({ ...shipping, line1: e.target.value })}
                  autoComplete="address-line1"
                />
              </div>
              <div className="field">
                <label htmlFor="ship-line2">Address line 2 (optional)</label>
                <input
                  id="ship-line2"
                  value={shipping.line2 ?? ""}
                  onChange={(e) => setShipping({ ...shipping, line2: e.target.value })}
                  autoComplete="address-line2"
                />
              </div>
              <div className="field-row address-row">
                <div className="field">
                  <label htmlFor="ship-city">City</label>
                  <input
                    id="ship-city"
                    value={shipping.city}
                    onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                    autoComplete="address-level2"
                  />
                </div>
                <div className="field">
                  <label htmlFor="ship-state">State</label>
                  <input
                    id="ship-state"
                    value={shipping.state}
                    onChange={(e) => setShipping({ ...shipping, state: e.target.value })}
                    autoComplete="address-level1"
                  />
                </div>
                <div className="field">
                  <label htmlFor="ship-pin">PIN code</label>
                  <input
                    id="ship-pin"
                    value={shipping.pinCode}
                    onChange={(e) => setShipping({ ...shipping, pinCode: e.target.value })}
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="postal-code"
                  />
                </div>
              </div>
            </section>
          )}

          {step === "pay" && checkout && (
            <>
              {error && <CheckoutError title="Payment couldn't start" message={error} />}
              {(checkout.shippingAddress ?? checkout.shippingReady) && (
                <section className="braun-card" aria-labelledby="billing-heading">
                  <div className="braun-card-head">
                    <h2 id="billing-heading">Billing &amp; delivery</h2>
                    <button type="button" onClick={() => setStep("address")}>
                      Edit
                    </button>
                  </div>
                  {checkout.shippingAddress ? (
                    <BillingPreview address={checkout.shippingAddress} />
                  ) : checkout.shippingSummary ? (
                    <BillingSummaryPreview summary={checkout.shippingSummary} />
                  ) : null}
                </section>
              )}

              <section className="braun-card" aria-labelledby="pay-heading">
                <h2 id="pay-heading">Payment method</h2>
                <p className="hint" style={{ margin: "0 0 1rem" }}>
                  Choose a method — AI Pay routes it through the mock bank.
                </p>

                <ul className="braun-method-list" role="radiogroup" aria-label="Payment method">
                  {AI_PAY_METHODS.map((opt) => {
                    const selected = method === opt.id;
                    return (
                      <li key={opt.id} className={`braun-method-item ${selected ? "is-selected" : ""}`}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          aria-expanded={selected}
                          aria-controls={`pay-details-${opt.id}`}
                          className={`braun-method-row ${selected ? "active" : ""}`}
                          onClick={() => setMethod(opt.id)}
                        >
                          <span className="braun-method-icon" aria-hidden>
                            {opt.icon}
                          </span>
                          <span className="braun-method-copy">
                            <strong>{opt.label}</strong>
                            <span>
                              {opt.subtitle} · Live demo
                            </span>
                          </span>
                          <span className="braun-method-radio" aria-hidden />
                        </button>
                        {selected && (
                          <div className="braun-method-details" id={`pay-details-${opt.id}`}>
                            <PaymentMethodFields method={opt.id} form={payForm} onChange={setPayForm} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )}

          {step === "challenge" && payment && (
            <section className="panel" aria-labelledby="auth-heading">
              <button
                type="button"
                className="back-link"
                onClick={() => {
                  setError(null);
                  setOtp("");
                  setMpin("");
                  setStep("pay");
                }}
              >
                ← Change payment method
              </button>
              <div className="panel-header">
                <h2 id="auth-heading">Verify with AI Pay</h2>
                <p>
                  {payment.challenge?.type === "MPIN"
                    ? "Enter your demo MPIN to authorize this AI Pay UPI payment."
                    : "Enter the OTP from the demo inbox to authorize AI Pay."}
                </p>
                {payment.challenge?.expiresAt && (
                  <ChallengeTimer
                    label={challengeCountdown.label}
                    isUrgent={challengeCountdown.isUrgent}
                    isExpired={challengeCountdown.isExpired}
                  />
                )}
              </div>

              {error && (
                <CheckoutError
                  id="auth-error"
                  title="Verification failed"
                  message={authErrorMessage(error, payment)}
                />
              )}

              {payment.challenge?.type === "OTP" && demoOtp && (
                <div className="sms-inbox">
                  <div className="sms-inbox-header">
                    <IconSms />
                    Demo SMS inbox
                  </div>
                  <p className="hint" style={{ margin: 0, fontSize: "0.8125rem" }}>
                    Simulates OTP delivery — not for production use.
                  </p>
                  <span className="otp-code">{demoOtp}</span>
                </div>
              )}

              <div className={`field ${error ? "field--invalid" : ""}`}>
                <label htmlFor="secret">
                  {payment.challenge?.type === "MPIN" ? "MPIN" : "One-time password"}
                </label>
                <input
                  id="secret"
                  value={payment.challenge?.type === "MPIN" ? mpin : otp}
                  onChange={(e) => {
                    if (error) setError(null);
                    if (payment.challenge?.type === "MPIN") {
                      setMpin(e.target.value);
                    } else {
                      setOtp(e.target.value);
                    }
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? "auth-error" : undefined}
                  type={payment.challenge?.type === "MPIN" ? "password" : "text"}
                  inputMode="numeric"
                  className={payment.challenge?.type === "MPIN" ? "mpin-input" : undefined}
                  maxLength={6}
                  placeholder={payment.challenge?.type === "MPIN" ? "••••" : "6-digit OTP"}
                  autoComplete="off"
                />
              </div>

              <p className="attempts-badge">
                <IconShield />
                {payment.challenge?.attemptsRemaining ?? 0} attempt
                {(payment.challenge?.attemptsRemaining ?? 0) === 1 ? "" : "s"} remaining
              </p>

            </section>
          )}

          {step === "result" && payment && (
            <section className="panel">
              <div className="result-hero">
                <div
                  className={`result-icon ${payment.status === "SUCCESS" ? "success" : "fail"}`}
                  aria-hidden
                >
                  {payment.status === "SUCCESS" ? <IconCheck /> : <IconX />}
                </div>
                <h2>
                  {payment.status === "SUCCESS"
                    ? "AI Pay successful"
                    : "AI Pay could not complete"}
                </h2>
                {payment.status === "SUCCESS" ? (
                  <>
                    <p style={{ color: "var(--text-muted)", margin: 0 }}>
                      Thank you. Your order was paid via AI Pay.
                    </p>
                    <div className="order-id-box">{payment.orderId}</div>
                  </>
                ) : (
                  <p style={{ color: "var(--text-muted)", margin: 0 }}>
                    {friendlyFailure(payment.failureCode)}
                  </p>
                )}
                <p className="hint" style={{ marginTop: "0.75rem" }}>
                  {formatPaidWith(payment)}
                </p>
              </div>
            </section>
          )}
        </main>

        {checkout && step !== "loading" && (
          <aside className="checkout-summary-column" aria-label="Order summary">
            <BraunOrderPanel
              checkout={checkout}
              amount={displayAmount}
              step={step}
              primary={primary}
              challengeTimeLabel={
                step === "challenge" && !challengeCountdown.isExpired
                  ? challengeCountdown.label
                  : null
              }
            />
          </aside>
        )}
      </div>

      <footer className="site-footer">
        <span>Indigo Lane · Interview exercise</span>
        <span>AI Pay hybrid assistant · No real payments</span>
      </footer>
        </div>
      </div>

      {checkout && step !== "loading" && assistantOpen && (
        <aside className="page-rail page-rail--assistant" aria-label="AI Pay assistant panel">
          <div id="checkout-assistant" className="checkout-assistant-full">
            <AiPayAssistant
              fullHeight
              step={step}
              method={method}
              challengeType={payment?.challenge?.type ?? null}
              totalLabel={totalLabel}
              onClose={() => {
                setAssistantOpen(false);
                assistantToggleRef.current?.focus();
              }}
            />
          </div>
        </aside>
      )}
    </div>
  );
}

function BillingSummaryPreview({
  summary,
}: {
  summary: NonNullable<Checkout["shippingSummary"]>;
}) {
  return (
    <address className="billing-preview">
      <strong>{summary.fullName}</strong>
      <span>
        {summary.city}, {summary.state} {summary.pinCode}
      </span>
      <span>{summary.phoneMasked}</span>
    </address>
  );
}

function BillingPreview({ address }: { address: ShippingAddress }) {
  const initials = address.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
  return (
    <div className="billing-preview">
      <div className="billing-avatar" aria-hidden>
        {initials}
      </div>
      <div>
        <strong>{address.fullName}</strong>
        <p>
          {address.line1}, {address.city} {address.pinCode}
          <br />+91 {address.phone}
        </p>
      </div>
    </div>
  );
}

function ProductThumb({ emoji }: { emoji: string }) {
  return (
    <div className="product-thumb" aria-hidden>
      {emoji}
    </div>
  );
}

function BraunOrderPanel({
  checkout,
  amount,
  step,
  primary,
  challengeTimeLabel,
}: {
  checkout: Checkout;
  amount: number;
  step: Step;
  primary: { label: string; onClick: () => void; disabled: boolean } | null;
  challengeTimeLabel: string | null;
}) {
  return (
    <section className="order-hero-card checkout-order-summary" aria-label="Order summary">
      <h3>Order summary</h3>
      <p>
        {checkout.items.length} items · Free shipping
        {step === "challenge" ? " · Awaiting verification" : ""}
      </p>
      {challengeTimeLabel && (
        <p className="order-challenge-timer" aria-live="polite">
          Time to verify: <strong>{challengeTimeLabel}</strong>
        </p>
      )}
      <ul className="summary-items-compact">
        {checkout.items.map((item) => (
          <li key={item.sku}>
            <span>
              {productEmoji(item.sku)} {item.name} × {item.quantity}
            </span>
            <span>{formatInr(item.unitPricePaise * item.quantity)}</span>
          </li>
        ))}
      </ul>
      <div className="order-total-row">
        <span>Total</span>
        <span>{formatInr(amount)}</span>
      </div>
      {primary && (
        <button
          type="button"
          className="btn btn-primary"
          style={{ marginTop: "1rem" }}
          disabled={primary.disabled}
          onClick={primary.onClick}
        >
          {primary.label}
        </button>
      )}
      <div className="trust-strip order-hero-trust">
        <IconShield />
        <span>Totals are server-calculated. Demo only.</span>
      </div>
    </section>
  );
}

function StepItem({
  index,
  label,
  active,
  done,
}: {
  index: number;
  label: string;
  active: boolean;
  done: boolean;
}) {
  const className = ["step-item", active && "active", done && "done"].filter(Boolean).join(" ");
  return (
    <div className={className} aria-current={active ? "step" : undefined}>
      <span className="step-dot" aria-hidden>
        {done ? "✓" : index}
      </span>
      <span className="step-label">{label}</span>
    </div>
  );
}

function CheckoutError({
  title,
  message,
  id,
}: {
  title: string;
  message: string;
  id?: string;
}) {
  return (
    <div
      className="checkout-alert checkout-alert--error"
      role="alert"
      aria-live="polite"
      id={id}
    >
      <IconAlert />
      <div>
        <p className="checkout-alert-title">{title}</p>
        <p className="checkout-alert-body">{message}</p>
      </div>
    </div>
  );
}

function authErrorMessage(apiMessage: string, payment: Payment): string {
  const locked = apiMessage.toLowerCase().includes("locked");
  if (locked) {
    return "Too many wrong attempts. Start a new checkout to try again.";
  }
  if (apiMessage.toLowerCase().includes("authentication failed")) {
    if (payment.challenge?.type === "MPIN") {
      return "That MPIN didn't match. For this demo, use 1234 with demo@upi.";
    }
    return "That OTP didn't match. Use the code in the demo SMS inbox below and try again.";
  }
  if (apiMessage.toLowerCase().includes("expired")) {
    return "This verification window expired. Go back and start payment again.";
  }
  return apiMessage;
}

function formatPaidWith(payment: Payment): string {
  const m = payment.maskedInstrument;
  if (m?.displayLabel) return `Paid with ${m.displayLabel}`;
  if (m?.last4) return `Paid with card ending ${m.last4}`;
  if (m?.maskedVpa) return `Paid with ${m.maskedVpa}`;
  return `Paid via ${payment.method}`;
}

function friendlyFailure(code: string | null): string {
  switch (code) {
    case "AUTH_FAILED":
      return "Authentication failed. Please check your OTP or MPIN.";
    case "INSUFFICIENT_FUNDS":
      return "Insufficient balance on the test account.";
    case "EXPIRED":
      return "The verification window expired. Please start again.";
    case "LOCKED":
      return "Too many failed attempts. This payment was locked.";
    default:
      return code ?? "Something went wrong. Please try again.";
  }
}

function IconShield() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconSms() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4v8z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 12l5 5L20 7"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconX() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function IconAlert() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 8v5M12 16h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
