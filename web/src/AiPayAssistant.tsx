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

const QUICK = ["Where is my OTP?", "How does UPI work?", "Is this a real charge?"];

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
    if (step === "pay" && method === "UPI") {
      return "UPI uses MPIN on the next step. QR scan would open your UPI app in a real store.";
    }
    if (step === "address") {
      return "Delivery address is saved on our server before payment starts.";
    }
    return `Your total is ${totalLabel}. Amount is always calculated on the server.`;
  }, [step, method, challengeType, totalLabel]);

  const answer = (question: string): string => {
    const q = question.toLowerCase();
    if (q.includes("otp") || q.includes("inbox")) {
      return "In this demo, OTP appears in the Demo SMS inbox after you start payment. Never share OTP with anyone.";
    }
    if (q.includes("upi") || q.includes("qr") || q.includes("mpin")) {
      return "Real UPI (and QR pay) completes in your UPI app with MPIN or biometric—not on the merchant page. This demo simulates that with VPA + MPIN.";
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
            Hi — I can explain OTP, UPI, and how this demo checkout works.
          </li>
        )}
        {messages.map((m, i) => (
          <li key={i} className={`ai-msg ${m.role}`}>
            {m.text}
          </li>
        ))}
      </ul>

      <div className="ai-quick">
        {QUICK.map((q) => (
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
          placeholder="Ask about this payment…"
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
