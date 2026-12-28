# Design: Mock Payment Checkout

The demo brands the payment layer as **AI Pay** (merchant storefront is **Indigo Lane**). AI Pay is the logical PSP/orchestration surface in the UI; the mock bank still handles OTP/MPIN behind it.

All listed methods (UPI, cards, wallet, net banking, EMI, pay later, Amazon Pay, Apple Pay, PayPal) initiate a real **mock-bank challenge** in this demo. **UPI** uses MPIN; every other method uses a demo **OTP** from the inbox API.

**README** is the quickstart (run, test, demo credentials). **This file** is the system design: boundaries, flows, data, and how reliability and security are implemented in code.

## System context

```mermaid
flowchart LR
  subgraph browser ["Browser"]
    UI["web / React"]
  end
  subgraph node ["Single Node process"]
    API["merchant-api / Express"]
    Pay["payments / orchestration"]
    Intel["ai-intelligence / rules"]
    Bank["mock-bank / auth + ledger"]
    Shared["shared / validation, config"]
  end
  UI -->|"/api/* JSON"| API
  API --> Pay
  API --> Intel
  Pay --> Bank
  Pay --> Shared
  Intel --> Pay
  Bank --> Shared
```

| Boundary | What crosses it | What must not |
|----------|-----------------|---------------|
| Browser ↔ merchant API | Checkout id, masked instruments, challenge metadata, shipping **summary** | PAN, CVV, OTP, MPIN, full street address |
| `payments` ↔ `mock-bank` | Method, instrument lookup key, amount, OTP/MPIN at confirm | Merchant never persists raw secrets |
| `ai-intelligence` ↔ rest | Payment status, method, attempt counts, failure codes | Any secret or PAN; **no** approve/decline |

There is no separate database, queue, or PSP SaaS: two in-memory maps (`MerchantStore`, `MockBankStore`) inside one process. That keeps the repo interview-sized while still separating **merchant orchestration** from **issuer/bank behavior** as you would in production.

## Architecture

Modular monolith (single Node process, separate modules):

| Module | Responsibility |
|--------|----------------|
| `web` | Checkout UI; calls merchant API only |
| `merchant-api` | REST endpoints, rate limits, request validation |
| `payments` | Checkout creation, payment state machine, idempotency, masking at initiate |
| `mock-bank` | Seeded accounts, OTP generation, MPIN hash verification, balance debit |
| `shared` | Types, Luhn/VPA validation, masking, log redaction, idempotency fingerprints, config |
| `ai-intelligence` | Deterministic risk signals from sanitized metadata (no secrets, no auth decisions) |

```mermaid
sequenceDiagram
  participant UI as web
  participant API as merchant_api
  participant Pay as payments
  participant Bank as mock_bank

  UI->>API: POST /api/checkouts
  API->>Pay: createCheckout
  Pay-->>UI: amount 249900 paise
  UI->>API: POST /api/payments
  API->>Pay: initiatePayment
  Pay->>Bank: startChallenge
  Bank-->>Pay: challengeId
  Pay-->>UI: CHALLENGE_PENDING
  UI->>API: POST /api/payments/:id/confirm
  Pay->>Bank: authenticate
  Bank-->>Pay: ok or failure
  Pay-->>UI: SUCCESS or FAILED
```

## Payment state machine

```
CREATED → CHALLENGE_PENDING → SUCCESS | FAILED | EXPIRED
```

- **Initiate**: validate instrument format; mask and persist safe fields; mock bank starts challenge (5-minute TTL).
- **Confirm**: only while `CHALLENGE_PENDING`; mock bank verifies OTP/MPIN, then checks balance.
- **Expired**: lazy check on confirm (and on read) if past `challengeExpiresAt`.
- **Lockout**: three failed auth attempts → `FAILED` with `LOCKED`.
- **Idempotency**: `Idempotency-Key` maps to `{ paymentId, fingerprint }`. The fingerprint is a SHA-256 hash of checkout id, method, and normalized instrument fields (PAN, expiry, VPA, etc.). **CVV, OTP, and MPIN are never included.** Reusing a key with a different fingerprint returns `409`.
- **One active payment per checkout**: a new initiate cancels any in-flight challenge. Confirm is rejected if the checkout is already paid, so a second payment cannot debit the mock bank.
- Successful confirm is replay-safe (returns original success).

## Card flow

1. User enters synthetic PAN, expiry, CVV.
2. Backend validates format and Luhn; expiry must be in the future.
3. Merchant stores masked card (`brand`, `last4`, expiry) only.
4. Mock bank generates a 6-digit OTP (demo inbox endpoint exposes it — not for production).
5. User submits OTP; mock bank verifies, debits balance if sufficient.

## UPI flow

1. User enters VPA (e.g. `demo@upi`).
2. Backend validates VPA shape; stores masked VPA.
3. Mock bank expects MPIN challenge (no OTP). UPI accounts store **scrypt** hashes with per-account salts (not reversible).
4. User enters MPIN on a **simulated** screen.

**Production distinction:** real UPI MPIN is entered in an authorized UPI app or NPCI-supported flow, not on a merchant checkout page. This demo collects MPIN only to illustrate the challenge/confirm pattern.

## Data: stored vs transient

| Data | Merchant store | Mock bank | Logs/responses |
|------|----------------|-----------|----------------|
| Checkout amount (₹2,499) | Yes | — | Yes |
| Masked card / VPA | Yes | — | Yes |
| Payment status, order id | Yes | — | Yes |
| Full PAN, CVV | Transit only | Lookup key at challenge (demo) | Never |
| OTP | Never | Short-lived for challenge | Demo inbox only |
| MPIN | Never | scrypt hash + salt on UPI account | Never |
| Shipping street / phone (full) | Checkout record (server) | — | Public GET/PUT responses expose **summary only** (city, masked phone) |

## API contracts (summary)

**POST /api/checkouts** — creates demo checkout; amount is always `249900` paise / INR.

**PUT /api/checkouts/:id/shipping** — saves validated delivery address (name, phone, lines, city, state, PIN). Required before `POST /api/payments`. Full address stays on the server checkout record; API responses return `shippingReady` and `shippingSummary` only (no `line1` / full phone on public checkout payloads).

**POST /api/payments** — body: `{ checkoutId, method, card? | upi? }`. Optional `amountPaise` is rejected if it does not match checkout (tamper test). Header: `Idempotency-Key` (min 8 chars).

**POST /api/payments/:id/confirm** — body: `{ otp }` or `{ mpin }`. Generic failure messages for auth errors.

**GET /api/demo/inbox?paymentId=`** — returns `{ demoOnly, warning, otp }` while challenge is pending (requires `DEMO_MODE` not disabled). OTP is cleared after success, lockout, expiry, or challenge invalidation.

**GET /api/payments/:id/intelligence`** — deterministic risk signals, recommended actions, and explanation from sanitized payment metadata. Does not authorize or decline payments and never receives PAN/CVV/OTP/MPIN.

Payment initiate, confirm, and GET payment responses may include an `intelligence` object for the UI.

## Reliability and concurrency

**Problem:** Duplicate clicks, retried `POST /api/payments`, or parallel `confirm` must not double-charge one checkout.

**Mechanisms (all in `server/src/payments/service.ts`):**

| Mechanism | Behavior |
|-----------|----------|
| Idempotency-Key + fingerprint | Same key + same fingerprint → same `paymentId`; different fingerprint → `409` |
| One active payment per checkout | New initiate calls `cancelPayment` on prior `CREATED` / `CHALLENGE_PENDING` |
| Checkout `PAID` gate | Confirm and new initiate blocked once checkout is `PAID` |
| `confirmingLocks` + `checkoutConfirmLocks` | In-memory mutex: concurrent confirm on same payment/checkout gets `409` while one runs |
| Confirm replay | After `SUCCESS`, repeat confirm returns existing success (same `orderId`) |

**Lazy expiry:** `refreshExpiry` on read/confirm moves `CHALLENGE_PENDING` → `EXPIRED` when TTL passed and clears OTP in the mock bank.

```mermaid
stateDiagram-v2
  [*] --> OPEN: createCheckout
  OPEN --> OPEN: save shipping
  OPEN --> PAID: payment SUCCESS
  note right of PAID: checkout terminal

  state Payment {
    [*] --> CREATED
    CREATED --> CHALLENGE_PENDING: startChallenge
    CHALLENGE_PENDING --> SUCCESS: authenticate ok
    CHALLENGE_PENDING --> FAILED: lockout / NSF / cancel
    CHALLENGE_PENDING --> EXPIRED: TTL
    SUCCESS --> [*]
    FAILED --> [*]
    EXPIRED --> [*]
  }
```

## AI Payment Intelligence

**Purpose:** Explainable signals for operators and shoppers—not authorization.

**Pipeline:**

1. `intelligenceForPayment(paymentId)` reads **merchant store only** (status, method, auth attempts, sibling payment count).
2. `analyzePaymentIntelligence()` applies fixed rules (`HIGH_TICKET`, `RETRY_ACTIVITY`, `FAILED_AUTH_ATTEMPTS`, etc.).
3. API attaches `intelligence` to payment responses; UI renders `PaymentIntelligencePanel` (risk level, signals, recommended actions).

**Explicit non-goals:** No LLM required in the default path; no outbound call with card/UPI secrets; intelligence output does not change payment state.

Optional future: LLM only to paraphrase the deterministic `explanation` string, with the same sanitized input.

## Idempotency fingerprint (implementation)

Implemented in `server/src/shared/idempotency.ts`:

- Canonical string: version, `checkoutId`, `method`, then normalized non-secret instrument fields (e.g. normalized PAN, expiry, VPA).
- Hash: SHA-256 hex digest stored beside `paymentId` in `MerchantStore.idempotencyIndex`.
- **Excluded by design:** `cvv`, `otp`, `mpin` (and anything only known at confirm).

This matches PSP practice: idempotency keys identify *the same payment attempt*, not merely the same HTTP client retry with different card numbers.

## Where to read the code

| Concern | Primary files |
|---------|----------------|
| HTTP surface | `server/src/merchant-api/routes.ts`, `parse-payment-body.ts` |
| State machine + locks | `server/src/payments/service.ts` |
| Idempotency store | `server/src/payments/store.ts` |
| Challenges, OTP, MPIN verify | `server/src/mock-bank/store.ts`, `accounts.ts` |
| scrypt MPIN | `server/src/shared/mpin.ts` |
| Validation / masking | `server/src/shared/validation.ts`, `instrument.ts`, `masking.ts` |
| Public shipping shape | `server/src/shared/shipping-public.ts` |
| Env: CORS, demo mode | `server/src/shared/config.ts` |
| Risk rules | `server/src/ai-intelligence/analyze.ts`, `service.ts` |
| Checkout UI + intelligence panel | `web/src/App.tsx`, `PaymentIntelligencePanel.tsx`, `api.ts` |

Automated coverage: `server/tests/*.test.ts` (payments, idempotency, security, mpin, intelligence).

## Security decisions (demo scope)

- Server owns order amount; frontend displays backend total only.
- Secrets forwarded to mock bank on confirm/initiate path and not written to merchant maps.
- Structured log redaction for known secret fields.
- Rate limiting on initiate and confirm.
- In-memory confirm lock (per payment and per checkout) to reduce double-submit races.
- OTP generated with `crypto.randomInt`; demo inbox gated by `DEMO_MODE`.
- CORS allowlist via `CORS_ORIGINS` (comma-separated; default `http://localhost:5173`).
- Generic user-facing auth failure text.

## Mocked vs implemented

| Implemented (demo) | Mocked |
|--------------------|--------|
| REST APIs, UI, state machine | Catalog, auth, shipping |
| Luhn, VPA, expiry checks | Card networks, 3-D Secure |
| OTP/MPIN challenge lifecycle | NPCI, SMS, issuer systems |
| Balance check on mock accounts | Settlement, reconciliation, refunds |

## Production differences

- **Cards:** use hosted fields or tokenization so PAN/CVV never touch merchant servers (PCI scope reduction).
- **UPI:** MPIN and device binding stay inside the UPI ecosystem.
- **Bank:** HSM/vault, webhooks, idempotency at PSP, reconciliation, dispute handling, and strong audit trails.
- **OTP:** delivered via SMS/app channels; never exposed via a merchant-visible inbox API.