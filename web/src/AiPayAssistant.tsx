import { useMemo, useState } from "react";
import type { CheckoutPayMethod } from "./paymentMethods";

type Step = "loading" | "cart" | "address" | "pay" | "challenge" | "result";

type Props = {
  step: Step;
  method: CheckoutPayMethod;
  challengeType?: "OTP" | "MPIN" | null;
  totalLabel: string;
  onClose?: () => void;
  fullHeight?: boolean;
};

type Msg = { role: "user" | "assistant"; text: string };

const QUICK_BY_STEP: Record<Step, string[]> = {
  loading: ["Is this a real charge?"],
  cart: ["What is the order total?", "Is this a real charge?"],
  address: ["Why do you need my address?", "Is this a real charge?"],
  pay: [
    "Which demo card works?",
    "Is my card number valid?",
    "UPI vs card in this demo?",
    "Is this a real charge?",
  ],
  challenge: ["Where is my OTP?", "How does UPI MPIN work?"],
  result: ["Start another checkout?", "Is this a real charge?"],
};

export function AiPayAssistant({
  step,
  method,
  challengeType,
  totalLabel,
  onClose,
  fullHeight = false,
}: Props) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);

  const contextTip = useMemo(() => {
    if (step === "challenge" && challengeType === "MPIN") {
      return "UPI MPIN is simulated here; in production you approve in your UPI app.";
    }
    if (step === "challenge" && challengeType === "OTP") {
      return "Check the demo SMS inbox on the left for your 6-digit OTP.";
    }
    if (step === "pay") {
      if (method === "UPI") {
        return "Pick your method and enter demo details here. UPI uses demo@upi + MPIN 1234 after you tap Pay.";
      }
      if (method === "CARD") {
        return "Use test card 4111…1111, expiry 12/30, CVV 123. The server checks Luhn and expiry before OTP.";
      }
      return "Choose a method and fill demo fields before Pay — ask me about test cards, UPI, or wallets.";
    }
    if (step === "address") {
      return "Delivery address is saved on our server before payment starts.";
    }
    return `Your total is ${totalLabel}. Amount is always calculated on the server.`;
  }, [step, method, challengeType, totalLabel]);

  const quickPrompts = QUICK_BY_STEP[step];

  const answer = (question: string): string => {
    const q = question.toLowerCase();
    if (
      q.includes("valid") ||
      q.includes("luhn") ||
      q.includes("card number") ||
      q.includes("which card") ||
      q.includes("demo card") ||
      q.includes("test card")
    ) {
      return (
        "Demo success card: 4111111111111111, expiry 12/30, CVV 123 (Luhn-valid). " +
        "Insufficient-funds test: 4000000000000002. The API validates format, Luhn, and future expiry—invalid PANs are rejected before Pay completes. " +
        "Don't paste real cards here."
      );
    }
    if (q.includes("otp") || q.includes("inbox")) {
      if (step === "pay") {
        return "OTP shows up after you tap Pay: open the Demo SMS inbox on the verify step (card and most methods). UPI uses MPIN instead of inbox OTP.";
      }
      return "In this demo, OTP appears in the Demo SMS inbox after you start payment. Never share OTP with anyone.";
    }
    if (q.includes("upi") || q.includes("qr") || q.includes("mpin")) {
      if (step === "pay") {
        return "Demo UPI: VPA demo@upi, then MPIN 1234 on verify. broke@upi tests low balance. Real UPI would finish in your bank app, not on this page.";
      }
      return "Real UPI (and QR pay) completes in your UPI app with MPIN or biometric—not on the merchant page. This demo simulates that with VPA + MPIN.";
    }
    if (q.includes("vs") || q.includes("difference") || (q.includes("card") && q.includes("upi"))) {
      return "In this demo: cards (and wallet/netbanking/etc.) get a 6-digit OTP in the inbox after Pay; UPI skips inbox OTP and asks for MPIN instead.";
    }
    if (q.includes("real") || q.includes("charge") || q.includes("safe")) {
      return "This is a sandbox. Synthetic cards and VPAs only—no money moves. AI Pay is a mock payment layer for the exercise.";
    }
    if (q.includes("when") || q.includes("total") || q.includes("amount")) {
      return `You'll pay ${totalLabel} once verification succeeds. The checkout total comes from the backend, not the browser.`;
    }
    if (q.includes("wallet") || q.includes("emi") || q.includes("paypal")) {
      return "Each method uses AI Pay + mock bank. Most methods use inbox OTP; UPI alone uses MPIN in this demo.";
    }
    if (step === "pay") {
      return "On this step you can ask about demo cards, UPI VPAs, wallets, or whether amounts are real—before you tap Pay.";
    }
    return "Ask about OTP, UPI/QR, totals, or whether this is a real charge. I won't ask for card numbers or MPIN.";
  };

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMessages((m) => [
      ...m,
      { role: "user", text: trimmed },
      { role: "assistant", text: answer(trimmed) },
    ]);
    setInput("");
  };

  return (
    <section
      className={`ai-assistant${fullHeight ? " ai-assistant--full" : ""}`}
      aria-label="AI Pay assistant"
    >
      <header className="ai-assistant-head">
        <span className="ai-assistant-badge">AI</span>
        <strong>Payment assistant</strong>
        {onClose ? (
          <button type="button" className="ai-assistant-close" onClick={onClose} aria-label="Close assistant">
            ×
          </button>
        ) : (
          <span className="ai-sparkle" aria-hidden>
            ✦
          </span>
        )}
      </header>
      <p className="ai-context-tip">{contextTip}</p>

      <ul className="ai-thread">
        {messages.length === 0 && (
          <li className="ai-msg assistant">
            {step === "pay"
              ? "Ask about test cards, UPI, or any method before you pay — e.g. “Which demo card works?”"
              : "Hi — I can explain OTP, UPI, and how this demo checkout works."}
          </li>
        )}
        {messages.map((m, i) => (
          <li key={i} className={`ai-msg ${m.role}`}>
            {m.text}
          </li>
        ))}
      </ul>

      <div className="ai-quick">
        {quickPrompts.map((q) => (
          <button key={q} type="button" className="ai-chip" onClick={() => send(q)}>
            {q}
          </button>
        ))}
      </div>

      <form
        className="ai-compose"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={step === "pay" ? "Ask before you pay…" : "Ask about this payment…"}
          aria-label="Ask payment assistant"
        />
        <button type="submit" className="ai-send" aria-label="Send">
          →
        </button>
      </form>
      <p className="ai-disclaimer">Don&apos;t share card details or MPIN with the assistant.</p>
    </section>
  );
}
