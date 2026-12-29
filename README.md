# Demo Payment Checkout (AI Pay)

A mock e-commerce checkout using **AI Pay** as the payment layer—demonstrating payment lifecycle design, merchant vs mock-bank boundaries, and security handling for card (OTP) and UPI (MPIN) flows.

**Synthetic credentials only.** Do not enter real card or banking details.

## Overview

- Fixed demo cart: **3 items**, total **₹2,499** (amount owned by the backend)
  - Essential Fleece Hoodie · City Runner Sneakers · Performance Socks (3-pack)
- Payment methods: **UPI, cards, wallet, net banking, EMI, pay later, Amazon Pay, Apple Pay, PayPal**
- Mock bank issues OTP / verifies MPIN and balance
- In-memory stores only (no external database or payment provider)

## Prerequisites

- Node.js 20+

## Install

```bash
npm install
```

## Run

**Both API + web must run.** If you only start `dev:web`, Vite logs `http proxy error: /api/checkouts` / `ECONNREFUSED` because nothing listens on port `3001`.

**Easiest — one terminal:**

```bash
npm install
npm run dev
```

Starts the merchant API (`3001`) and checkout UI (`5173`) together.

**Or two terminals:**

```bash
npm run dev:server   # port 3001 — start this first
npm run dev:web      # port 5173
```

Open [http://localhost:5173](http://localhost:5173). The Vite dev server proxies `/api` to the merchant API on port `3001`.

**API docs (Swagger UI):** [http://localhost:3001/api/docs](http://localhost:3001/api/docs) — also [http://localhost:5173/api/docs](http://localhost:5173/api/docs) via the dev proxy. Machine-readable spec: `GET /api/openapi.json` or `/api/openapi.yaml` (`server/src/merchant-api/openapi.yaml`).

## Test

```bash
npm test
npm run build
```

## Environment (server)

| Variable | Default | Purpose |
|----------|---------|---------|
| `PORT` | `3001` | Merchant API port |
| `MERCHANT_API_KEY` | *(unset)* | If set, all `/api/*` routes (except `/docs`, `/openapi.*`) require `Authorization: Bearer <key>` or `X-Merchant-Api-Key` |
| `VITE_MERCHANT_API_KEY` | *(unset)* | Same value as `MERCHANT_API_KEY`; both can live in repo-root `.env` (see `.env.example`) |
| `DEMO_MODE` | on | Set `false` to disable `GET /api/demo/inbox` |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated browser origins |

## Demo credentials

All payment methods are **live in the demo** (mock bank). **UPI** uses MPIN; everything else uses a **6-digit OTP** from the demo inbox.

| Method | Test input |
|--------|------------|
| Card success | `4111111111111111`, `12/30`, CVV `123` + inbox OTP |
| Card insufficient funds | `4000000000000002` |
| UPI success | `demo@upi`, MPIN `1234` |
| UPI insufficient funds | `broke@upi`, MPIN `1234` |
| Wallet | Mobile `9876543210` + inbox OTP |
| Net banking | HDFC or ICICI + inbox OTP |
| EMI | 6 or 12 months + inbox OTP |
| Pay later | Simpl or LazyPay + inbox OTP |
| Amazon Pay | `demo@amazon.com` + inbox OTP |
| Apple Pay | `iphone-demo` + inbox OTP |
| PayPal | `demo@paypal.com` + inbox OTP |

## API (merchant)

- `POST /api/checkouts`
- `GET /api/checkouts/:id`
- `PUT /api/checkouts/:id/shipping` — required before payment
- `POST /api/payments` (requires `Idempotency-Key` header)
- `POST /api/payments/:id/confirm`
- `GET /api/payments/:id`
- `GET /api/demo/inbox?paymentId=` — **demo only** (`DEMO_MODE`), simulates SMS OTP delivery

Public checkout responses include `shippingSummary` (masked) instead of full street address. Idempotency keys are bound to a **request fingerprint** (instrument + checkout); reusing a key with a different card or VPA returns `409`.

See **[DESIGN.md](DESIGN.md)** for full system design (boundaries, state machine, idempotency, concurrency, code map). Use that doc for interviews or reviews; this README stays the runbook.

## Project layout

- `web/` — React checkout UI
- `server/src/merchant-api/` — Express routes
- `server/src/payments/` — orchestration and state machine
- `server/src/mock-bank/` — mock authentication (scrypt MPIN, `randomInt` OTP)
- `server/src/shared/` — types, validation, masking, redaction
- `server/tests/` — backend tests