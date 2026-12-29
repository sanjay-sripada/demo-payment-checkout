import type { NextFunction, Request, Response } from "express";
import { merchantApiKey } from "../shared/config.js";

/** Swagger spec + UI (credentials entered in Authorize for trying protected routes). */
export function isPublicApiPath(path: string): boolean {
  return (
    path === "/openapi.json" ||
    path === "/openapi.yaml" ||
    path === "/docs" ||
    path.startsWith("/docs/")
  );
}

export function extractApiCredential(req: Request): string | null {
  const auth = req.header("Authorization");
  if (auth) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (match?.[1]) return match[1].trim();
  }
  const apiKey = req.header("X-Merchant-Api-Key");
  if (apiKey?.trim()) return apiKey.trim();
  return null;
}

/**
 * When MERCHANT_API_KEY is set, requires Bearer token or X-Merchant-Api-Key.
 * When unset, auth is disabled (local/tests).
 */
export function merchantApiAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const expected = merchantApiKey();
  if (!expected) {
    next();
    return;
  }

  if (isPublicApiPath(req.path)) {
    next();
    return;
  }

  const provided = extractApiCredential(req);
  if (!provided || provided !== expected) {
    res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Valid merchant API credentials required (Bearer or X-Merchant-Api-Key)",
      },
    });
    return;
  }

  next();
}