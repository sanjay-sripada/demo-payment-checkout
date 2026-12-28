# Design: Mock Payment Checkout

The demo brands the payment layer as **AI Pay** (merchant storefront is **Indigo Lane**). AI Pay is the logical PSP/orchestration surface in the UI; the mock bank still handles OTP/MPIN behind it.

All listed methods (UPI, cards, wallet, net banking, EMI, pay later, Amazon Pay, Apple Pay, PayPal) initiate a real **mock-bank challenge** in this demo. **UPI** uses MPIN; every other method uses a demo **OTP** from the inbox API.

## Architecture

Modular monolith (single Node process, separate modules):

| Module | Responsibility |
|--------|----------------|
| `web` | Checkout UI; calls merchant API only |
| `merchant-api` | REST endpoints, rate limits, request validation |
| `payments` | Checkout creation, payment state machine, idempotency, masking at initiate |
| `mock-bank` | Seeded accounts, OTP generation, MPIN hash verification, balance debit |
| `shared` | Types, Luhn/VPA validation, masking, log redaction |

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
- **Idempotency**: duplicate `POST /api/payments` with same `Idempotency-Key` returns the same payment only when checkout and method match; reuse across a different checkout or method is rejected.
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
3. Mock bank expects MPIN challenge (no OTP).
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
| MPIN | Never | Hash on UPI account | Never |

## API contracts (summary)

**POST /api/checkouts** — creates demo checkout; amount is always `249900` paise / INR.

**PUT /api/checkouts/:id/shipping** — saves validated delivery address (name, phone, lines, city, state, PIN). Required before `POST /api/payments`. Address is stored on the checkout record (PII for fulfillment), separate from payment secrets.

**POST /api/payments** — body: `{ checkoutId, method, card? | upi? }`. Optional `amountPaise` is rejected if it does not match checkout (tamper test). Header: `Idempotency-Key` (min 8 chars).

**POST /api/payments/:id/confirm** — body: `{ otp }` or `{ mpin }`. Generic failure messages for auth errors.

**GET /api/demo/inbox?paymentId=`** — returns `{ demoOnly, warning, otp }` for card payments in challenge state.

## Security decisions (demo scope)

- Server owns order amount; frontend displays backend total only.
- Secrets forwarded to mock bank on confirm/initiate path and not written to merchant maps.
- Structured log redaction for known secret fields.
- Rate limiting on initiate and confirm.
- In-memory confirm lock to reduce double-submit races.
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