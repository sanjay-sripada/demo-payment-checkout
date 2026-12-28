import { Router, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { intelligenceForPayment } from "../ai-intelligence/service.js";
import { isDemoMode } from "../shared/config.js";
import { redactForLog } from "../shared/redaction.js";
import { parseInitiateInstrument } from "./parse-payment-body.js";
import {
  assertCheckoutAmountIntegrity,
  confirmPayment,
  createCheckout,
  getCheckout,
  getDemoInbox,
  getPaymentPublic,
  initiatePayment,
  publicCheckout,
  setShippingAddress,
} from "../payments/service.js";
import type { ShippingAddress } from "../shared/types.js";

const initiateLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const confirmLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
});

export const apiRouter = Router();

function paramId(value: string | string[]): string {
  return Array.isArray(value) ? value[0] : value;
}

apiRouter.post("/checkouts", (_req: Request, res: Response) => {
  const checkout = createCheckout();
  res.status(201).json({ checkout: publicCheckout(checkout) });
});

apiRouter.get("/checkouts/:id", (req: Request, res: Response) => {
  const checkout = getCheckout(paramId(req.params.id));
  if (!checkout) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Checkout not found" } });
    return;
  }
  res.json({ checkout: publicCheckout(checkout) });
});

apiRouter.put("/checkouts/:id/shipping", (req: Request, res: Response) => {
  const body = req.body as ShippingAddress;
  if (!body?.fullName || !body.line1 || !body.city || !body.state || !body.pinCode || !body.phone) {
    res.status(400).json({
      error: { code: "INVALID_REQUEST", message: "Complete shipping address is required" },
    });
    return;
  }
  console.log("[checkout] shipping", redactForLog({ checkoutId: paramId(req.params.id) }));
  const result = setShippingAddress(paramId(req.params.id), body);
  if (!result.ok) {
    res.status(result.status).json({ error: { code: "INVALID_REQUEST", message: result.message } });
    return;
  }
  res.json({ checkout: result.checkout });
});

apiRouter.post("/payments", initiateLimiter, (req: Request, res: Response) => {
  const idempotencyKey = req.header("Idempotency-Key");
  if (!idempotencyKey || idempotencyKey.length < 8) {
    res.status(400).json({
      error: { code: "INVALID_REQUEST", message: "Idempotency-Key header is required" },
    });
    return;
  }

  const { checkoutId, method, amountPaise } = req.body as {
    checkoutId?: string;
    method?: string;
    amountPaise?: number;
  };

  if (!checkoutId || !method) {
    res.status(400).json({ error: { code: "INVALID_REQUEST", message: "checkoutId and method are required" } });
    return;
  }

  if (!assertCheckoutAmountIntegrity(checkoutId, amountPaise)) {
    res.status(400).json({
      error: { code: "INVALID_REQUEST", message: "Amount does not match checkout" },
    });
    return;
  }

  const parsed = parseInitiateInstrument(method, req.body as Record<string, unknown>);
  if ("error" in parsed) {
    res.status(400).json({ error: { code: "INVALID_REQUEST", message: parsed.error } });
    return;
  }

  console.log("[payments] initiate", redactForLog({ checkoutId, method, idempotencyKey }));

  const result = initiatePayment({
    checkoutId,
    instrument: parsed,
    idempotencyKey,
  });

  if (!result.ok) {
    res.status(result.status).json({ error: { code: result.code, message: result.message } });
    return;
  }
  res.status(201).json({
    payment: result.payment,
    intelligence: intelligenceForPayment(result.payment.id),
  });
});

apiRouter.post("/payments/:id/confirm", confirmLimiter, (req: Request, res: Response) => {
  const { otp, mpin } = req.body as { otp?: string; mpin?: string };
  const secret = otp ?? mpin;
  if (!secret) {
    res.status(400).json({ error: { code: "INVALID_REQUEST", message: "otp or mpin required" } });
    return;
  }

  console.log("[payments] confirm", redactForLog({ paymentId: req.params.id }));

  const result = confirmPayment({ paymentId: paramId(req.params.id), secret });
  if (!result.ok) {
    res.status(result.status).json({
      error: { code: result.code, message: result.message },
      payment: result.payment ?? undefined,
    });
    return;
  }
  res.json({
    payment: result.payment,
    intelligence: intelligenceForPayment(result.payment.id),
  });
});

apiRouter.get("/payments/:id", (req: Request, res: Response) => {
  const payment = getPaymentPublic(paramId(req.params.id));
  if (!payment) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Payment not found" } });
    return;
  }
  res.json({
    payment,
    intelligence: intelligenceForPayment(payment.id),
  });
});

apiRouter.get("/payments/:id/intelligence", (req: Request, res: Response) => {
  const intel = intelligenceForPayment(paramId(req.params.id));
  if (!intel) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Payment not found" } });
    return;
  }
  res.json({ intelligence: intel });
});

apiRouter.get("/demo/inbox", (req: Request, res: Response) => {
  if (!isDemoMode()) {
    res.status(403).json({
      error: { code: "FORBIDDEN", message: "Demo inbox is disabled outside demo mode" },
    });
    return;
  }
  const paymentId = req.query.paymentId;
  if (typeof paymentId !== "string" || !paymentId) {
    res.status(400).json({ error: { code: "INVALID_REQUEST", message: "paymentId query required" } });
    return;
  }
  const inbox = getDemoInbox(paymentId);
  if (!inbox) {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "No demo OTP available for this payment" },
    });
    return;
  }
  res.json({
    demoOnly: true,
    warning: inbox.message,
    otp: inbox.otp,
  });
});

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  console.error("[error]", redactForLog(err instanceof Error ? err.message : err));
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Unexpected error" } });
}