type Props = {
  label: string;
  isUrgent: boolean;
  isExpired: boolean;
};

export function ChallengeTimer({ label, isUrgent, isExpired }: Props) {
  const className = [
    "challenge-timer",
    isUrgent && "challenge-timer--urgent",
    isExpired && "challenge-timer--expired",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className} role="timer" aria-live="polite" aria-atomic="true">
      <span className="challenge-timer-label">
        {isExpired ? "Verification window expired" : "Complete within"}
      </span>
      {!isExpired && (
        <span className="challenge-timer-value" aria-label={`Time remaining ${label}`}>
          {label}
        </span>
      )}
    </div>
  );
}