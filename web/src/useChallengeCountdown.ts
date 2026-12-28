import { useEffect, useMemo, useState } from "react";

export const CHALLENGE_TTL_SECONDS = 5 * 60;

export function useChallengeCountdown(expiresAt: string | undefined, active: boolean) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active || !expiresAt) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [active, expiresAt]);

  return useMemo(() => {
    if (!expiresAt) {
      return {
        label: "5:00",
        isExpired: false,
        isUrgent: false,
        remainingSec: CHALLENGE_TTL_SECONDS,
      };
    }
    const end = new Date(expiresAt).getTime();
    const remainingMs = Math.max(0, end - Date.now());
    const remainingSec = Math.ceil(remainingMs / 1000);
    const mm = Math.floor(remainingSec / 60);
    const ss = remainingSec % 60;
    return {
      label: `${mm}:${ss.toString().padStart(2, "0")}`,
      isExpired: remainingMs <= 0,
      isUrgent: remainingSec > 0 && remainingSec <= 60,
      remainingSec,
    };
  }, [expiresAt, tick, active]);
}