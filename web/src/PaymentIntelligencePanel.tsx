import type { PaymentIntelligence } from "./api";

type Props = {
  intelligence: PaymentIntelligence | null;
};

const LEVEL_LABEL: Record<PaymentIntelligence["riskLevel"], string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  ELEVATED: "Elevated",
};

export function PaymentIntelligencePanel({ intelligence }: Props) {
  if (!intelligence) return null;

  return (
    <section
      className={`pay-intel pay-intel--${intelligence.riskLevel.toLowerCase()}`}
      aria-labelledby="pay-intel-heading"
    >
      <div className="pay-intel-head">
        <h3 id="pay-intel-heading">Payment intelligence</h3>
        <span className="pay-intel-badge">{LEVEL_LABEL[intelligence.riskLevel]} risk</span>
      </div>
      <p className="pay-intel-explanation">{intelligence.explanation}</p>
      {intelligence.signals.length > 0 && (
        <ul className="pay-intel-signals">
          {intelligence.signals.map((s) => (
            <li key={s.code}>{s.message}</li>
          ))}
        </ul>
      )}
      <div className="pay-intel-actions">
        <p className="hint" style={{ margin: "0 0 0.35rem", fontSize: "0.75rem" }}>
          Suggested next steps (does not approve or decline payments)
        </p>
        <ul>
          {intelligence.recommendedActions.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}