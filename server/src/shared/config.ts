/** Demo inbox and other sandbox-only endpoints. Default on unless explicitly disabled. */
export function isDemoMode(): boolean {
  const flag = process.env.DEMO_MODE?.toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return true;
}

export function corsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS ?? "http://localhost:5173";
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}