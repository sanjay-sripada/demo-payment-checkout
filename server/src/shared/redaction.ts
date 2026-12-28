const SECRET_KEYS = new Set([
  "pan",
  "cvv",
  "otp",
  "mpin",
  "card",
  "password",
  "secret",
  "phone",
  "line1",
  "line2",
  "fullName",
  "pinCode",
  "shippingAddress",
]);

export function redactForLog(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (/^\d{13,19}$/.test(value.replace(/\s/g, ""))) return "[REDACTED_PAN]";
    if (/^\d{3,6}$/.test(value)) return "[REDACTED_SECRET]";
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(redactForLog);
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactForLog(v);
      }
    }
    return out;
  }
  return value;
}

export function safeErrorMessage(publicMessage: string): { error: { code: string; message: string } } {
  return {
    error: {
      code: "REQUEST_FAILED",
      message: publicMessage,
    },
  };
}