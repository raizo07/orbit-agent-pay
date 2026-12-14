# Orbit

**Checkout and a spending firewall for AI agents on Stellar.**

Give your agents a wallet. Not a blank cheque.

Orbit is one unified checkout for the two agent payment rails Stellar shipped in 2026 — **x402** and **MPP** — wrapped in a local policy firewall that runs *before a signature exists*. An agent asks Orbit to pay a URL. Orbit reads the 402 challenge, checks the rail, merchant, asset, per-payment cap and today's budget, and only then signs. If any check fails, no credential is created and no funds move.

Built for **Stellar Hacks: Full Orbit 2026**.

**Live:** [https://orbit-agent-pay.vercel.app](https://orbit-agent-pay.vercel.app) · **Code:** [https://github.com/raizo07/orbit-agent-pay](https://github.com/raizo07/orbit-agent-pay)

**Track fit:** *Checkout for the CLI* (the `orbit pay` / Stellar CLI plugin) with the budget and merchant limits from *Agent wallet with real limits* layered in at signing time. The limits are enforced by the Orbit signer, not by an on-chain smart account.

![Orbit landing page](docs/screenshots/landing.png)

<p>
  <a href="docs/screenshots/playground-blocked.png"><img src="docs/screenshots/playground-blocked.png" width="49%" alt="Playground showing the premium endpoint blocked by the policy firewall" /></a>
  <a href="docs/screenshots/playground-success.png"><img src="docs/screenshots/playground-success.png" width="49%" alt="Playground showing a real x402 settlement on Stellar testnet" /></a>
</p>

> Left: the premium endpoint is refused before signing. Right: a 0.02 USDC x402 call settles with a real transaction hash and response body.

---

## Live proof (Stellar testnet)

All hashes below were confirmed successful on `stellar:testnet`. You can verify any of them with:

```bash
curl -s https://horizon-testnet.stellar.org/transactions/<HASH> | grep -E '"successful"|"ledger"|"created_at"'
```

or open the links.

| What | Rail | Amount | Evidence |
| --- | --- | --- | --- |
| Console agent → DEX Pulse (paid from the Playground) | x402 | 0.02 USDC | [`0b4111d6…c046`](https://stellar.expert/explorer/testnet/tx/0b4111d6e84480d6d8b86905ec4b70461ab86f211abb8f8dfdcb4b0a1be0c046) · ledger 6245746 |
| Console agent → DEX Pulse | x402 | 0.02 USDC | [`bd52327d…5373`](https://stellar.expert/explorer/testnet/tx/bd52327dfb3eccf1b64fd535a014880aba5d68249432f0baad0d37346df35373) · ledger 6245731 |
| Console agent → Route Quote | MPP charge | 0.01 USDC | [`3b9c027b…4190`](https://stellar.expert/explorer/testnet/tx/3b9c027b2db80e1714b77004c9585114e5f57f899cb6c157b7e60f5ac0cf4190) · ledger 6245737 |
| Console agent → Treasury Brief, after temporarily raising the cap to 0.10 | x402 | 0.10 USDC | [`fb1744d3…691c`](https://stellar.expert/explorer/testnet/tx/fb1744d3fc5bcf63b5f20eb396d27a17514c3e2002cac76b0f94082334a4691c) · ledger 6245801 |
| CLI wallet → DEX Pulse (`orbit pay`) | x402 | 0.02 USDC | [`da09e94b…342c`](https://stellar.expert/explorer/testnet/tx/da09e94bf27be561e0d2a8791ae80747816f7a8499af06af621479e5b66b342c) · ledger 6245541 |
| CLI wallet → Route Quote (`orbit pay`) | MPP charge | 0.01 USDC | [`7d57a9d9…b543`](https://stellar.expert/explorer/testnet/tx/7d57a9d93c104f0a023a9ad9dd592269191664530fc867893f98ebed9f11b543) · ledger 6245543 |
| Console agent → Treasury Brief (default policy) | x402 | 0.10 USDC | **Blocked** — `0.10 USDC exceeds the 0.05 USDC per-payment cap`. No signature, no ledger entry, no transaction. |

> On x402 settlements the transaction source is the facilitator's account (it sponsors the fee); the agent's signed authorization authorizes the USDC transfer, and the x402 receipt reports the agent as the payer. MPP charge transactions are built and signed by the paying wallet and broadcast by the seller. That is why a Stellar Expert view of an x402 tx and an MPP tx shows different source accounts.

### Live Vercel deployment

The app at [orbit-agent-pay.vercel.app](https://orbit-agent-pay.vercel.app) runs the same Express core as a Vercel Function, serves the SPA from `dist/web`, and persists policy/activity in a private Vercel Blob. That deployment started with a fresh store and accrued its own real testnet records, including:

| Deployed console agent call | Rail | Amount | Evidence |
| --- | --- | --- | --- |
| DEX Pulse, triggered through the API | x402 | 0.02 USDC | [`7975ca13…2d90`](https://stellar.expert/explorer/testnet/tx/7975ca13a6becca85a7c576f61ff3a4fcd0bde5211ddfaa0c3b9a0af88792d90) · ledger 6247401 |
| Route Quote | MPP charge | 0.01 USDC | [`9f5f1aa5…ccbd`](https://stellar.expert/explorer/testnet/tx/9f5f1aa5e408e6b4eae3c763be91a3bf42964ee0dc9a98d6d665f70ebaacccbd) · ledger 6247498 |
| DEX Pulse, paid from the live Playground | x402 | 0.02 USDC | [`963a31fc…a196`](https://stellar.expert/explorer/testnet/tx/963a31fc2395e86e6547372692b0dcc7a95e600e5a2142bf488dc02e544ba196) · ledger 6247507 |
| Treasury Brief at the default 0.05 cap | x402 | 0.10 USDC | **Blocked** in the live app — no signature, no transaction. |

The deployed console agent shares the same funded testnet wallet as the local console agent. The activity and policy shown in the live app live in Vercel Blob, not in this repository.

The testnet accounts used in those runs:

- Console agent: `GBDCBVIOU4UT7LFHVBJO3GT7QWVDDXNQDEZSSLKYXJNKP7WBBUHGNDHP`
- CLI agent: `GD3REMY2QVCQJQVZHIXX6AT3M4JYI25EITZRTIYPKTB6EIE4SLZVZRSO`
- Seller / `payTo`: `GCN6WOCKNOEQATIGGHMANK5BNZ2UBNHUAOA7C32RILDI2QC5XOX7I2M3`

No secret keys are committed. `.env.local`, `.orbit/` and `data/` are gitignored. The keys above are throwaway testnet accounts created by `pnpm setup:testnet`.

### What a judge can confirm in the running app

- **x402 settlement works.** A real payment was made from the Playground and from the CLI; the facilitator sponsored fees and the settlement header carried a successful transaction hash.
- **MPP settlement works.** A real MPP charge was built, signed by the CLI/client and broadcast by the selling server; the response carried a `Payment-Receipt` header with a transaction hash.
- **The firewall is not cosmetic.** Treasury Brief costs 0.10 USDC and is refused by default because the per-call cap is 0.05 USDC. Every check and the reason for refusal are stored in Activity. Raising the cap on the Policy page and retrying lets it through.
- **The CLI is a real checkout.** `orbit pay` auto-detects x402 or MPP, checks the local policy first, then signs. The built binary is also exposed as `stellar-orbit` for `stellar orbit …`.
- **The dashboard is live, not seeded mocks.** Settled calls, budget usage, balances, fee data and policy checks are read from the store and Stellar Horizon. Locally that store is a JSON file; on Vercel it is a private Blob.
- **The live deployment really runs.** The hosted app has settled its own x402 and MPP payments (including one triggered from the browser Playground) and refused the premium endpoint at the default cap.

---

## How to run

### Requirements

- Node.js 20+ (tested on 20.18.1; Node 22/24 should work)
- pnpm 9+ (Corepack is fine)
- Internet access to Stellar testnet: Horizon, Soroban RPC, Friendbot, the x402 facilitator and the testnet DEX
- No database, no Docker, no API key is required for the local testnet path. The Vercel deployment adds a private Vercel Blob for state.

### One command to start the demo

```bash
pnpm install
pnpm setup:testnet
pnpm dev
```

Then open **http://localhost:5173**. The API runs on **http://localhost:8787** and Vite proxies `/api` to it.

For a single production-style server (serves the built SPA and API from port 8787):

```bash
pnpm build
pnpm start
# open http://localhost:8787
```

`pnpm build` builds both the web console (`dist/web`) and the CLI binary (`dist/bin/index.js`).

### What `pnpm setup:testnet` does

1. Generates or reuses three throwaway Stellar testnet keypairs: the console agent, the CLI agent and the seller.
2. Funds them with Friendbot.
3. Opens USDC trustlines.
4. If a payer has less than 20 USDC, swaps 100 XLM → USDC on the testnet DEX using path payment strict send. (The testnet USDC float is free play money.)
5. Writes a populated, mode-600 `.env.local` (gitignored) and the CLI's local policy in `.orbit/policy.json`.

The script is safe to run again: existing keys are reused unless you pass `--force`. If a console store already exists, setup updates its seller/host so key rotation does not brick the app. If key rotation is intentional, you can also use **Restore defaults** on the Policy page.

> The Circle faucet is an alternative source of testnet USDC, but it is captcha-gated. The bootstrap script uses the testnet DEX so setup is fully scriptable.

### Environment variables

`pnpm setup:testnet` writes what you need. For reference, see [`.env.example`](.env.example).

| Variable | Purpose | Default after setup |
| --- | --- | --- |
| `PORT` | API/console port | `8787` |
| `STELLAR_NETWORK` | `testnet` (demo target) | `testnet` |
| `STELLAR_RPC_URL` | Soroban RPC | `https://soroban-testnet.stellar.org` |
| `STELLAR_HORIZON_URL` | Horizon | `https://horizon-testnet.stellar.org` |
| `ORBIT_PUBLIC_URL` | Canonical origin used in resource URLs and MPP challenges | `http://localhost:8787` |
| `AGENT_SECRET` | Console agent signing key | generated |
| `CLI_AGENT_SECRET` | CLI wallet signing key | generated |
| `SELLER_SECRET` | Seller key (seller needs a USDC trustline) | generated |
| `PAY_TO` | Seller public key; defaults to `SELLER_SECRET`'s public key | generated seller |
| `MPP_SECRET_KEY` | MPP challenge/receipt HMAC secret | generated random 32 bytes |
| `X402_FACILITATOR_URL` | x402 facilitator | `https://www.x402.org/facilitator` |
| `X402_FACILITATOR_API_KEY` | Optional bearer auth for a facilitator | unset |
| `ORBIT_DATA_DIR` | Console store directory | `./data` |
| `ORBIT_DIR` | CLI policy/ledger directory | `./.orbit` |
| `ORBIT_STORE` | Force store backend: `file`, `blob` or `memory` | auto (file locally, Blob on Vercel) |
| `ORBIT_BLOB_PATH` | Blob pathname when using Blob storage | `orbit/state.json` |
| `BLOB_READ_WRITE_TOKEN` / `BLOB_STORE_ID` | Supplied by a connected Vercel Blob store | injected on Vercel |
| `ORBIT_SECRET` | Optional CLI-only signing key override | unset |

Never reuse the generated keys on mainnet. This is an unaudited hackathon build.

### Deploying to Vercel

The repository is wired for Vercel Functions:

- `vercel.json`: builds `dist/web`, serves it as the output directory, routes `/api/:path*` into the single `api/index.ts` function (restoring the original path in the handler), and falls back SPA routes to `/index.html`.
- `api/index.ts`: boots the same `createApp()` used by `pnpm start`.
- `src/core/store.ts`: automatically uses private Vercel Blob storage when `BLOB_READ_WRITE_TOKEN` or `BLOB_STORE_ID` is present. Writes use Blob ETags for optimistic concurrency. If no Blob is connected it falls back to an ephemeral in-memory store on Vercel rather than touching the read-only filesystem.

A reproducible deployment from a clone:

```bash
# 1. Create/link the Vercel project (or import the GitHub repo in the dashboard)
vercel link --yes --project orbit-agent-pay

# 2. Create a private Blob store for console state and connect it.
#    --add-rw-token also supplies BLOB_READ_WRITE_TOKEN alongside OIDC.
vercel storage create orbit-state --type blob --access private --region iad1
vercel storage connect orbit-state --add-rw-token --yes

# 3. Set the app environment for Production. See .env.example for the names.
#    Do not set ORBIT_PUBLIC_URL for the default Vercel domain; the app resolves
#    VERCEL_PROJECT_PRODUCTION_URL / VERCEL_URL itself.
vercel env set --file ./production.env --environment production --force

# 4. Deploy.
vercel deploy --prod --yes
```

Required production variables (the funded testnet values, not placeholders): `AGENT_SECRET`, `SELLER_SECRET`, `PAY_TO`, `MPP_SECRET_KEY`, `STELLAR_NETWORK`, `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL`, `X402_FACILITATOR_URL`, and optionally `ORBIT_STORE=blob`, `ORBIT_BLOB_PATH=orbit/state.json`. `BLOB_READ_WRITE_TOKEN` / `BLOB_STORE_ID` come from the Blob store connection. The repository is connected to the Vercel project's Git integration on production branch `main`: pushes to `main` trigger production deployments automatically, and other branches or pull requests create preview deployments.

> The Vercel CLI emits some TypeScript diagnostics while building the function (its function compiler resolves a few Node-only packages differently from the local `tsc` setup), but the deployment completes and the function runs. Local `pnpm typecheck` is the authoritative type check. The function runs on Vercel's current Node runtime (nodejs26.x at the time of writing).

### Reset the demo

```bash
rm -rf data .orbit
pnpm setup:testnet
```

(`.orbit` holds CLI policy and ledger; removing it resets both. Removing `.env.local` as well rotates all testnet accounts when setup runs again.)

---

## Try the product

1. Open **http://localhost:5173** for the landing page, or go straight to **/app**.
2. On **Playground**, choose **Treasury Brief** and press **Pay 0.10 USDC**. The trace shows the decoded 402, all seven policy checks, one failed check and an empty signature log. Nothing is broadcast.
3. Choose **DEX Pulse** and press **Pay 0.02 USDC**. This is a real x402 purchase on testnet. The response body, trace and transaction hash appear in the panel.
4. Choose **Route Quote** and pay. This uses MPP charge instead of x402. Both rails use the same policy and the same receipt, ledger and UI.
5. On **Activity**, expand a row to inspect the exact checks that ran, the merchant, payee, resource, latency and response preview.
6. On **Policy**, lower the per-payment cap below 0.02 and try again to see a different refusal; raise it to 0.10 to let Treasury Brief through. **Restore defaults** returns to 0.05 / 1.00 USDC.
7. On **Endpoints**, copy a URL or click through to the 402 challenge.

The default policy is deliberately conservative:

- Guard armed
- x402 and MPP enabled
- USDC allowlisted with **0.05 USDC per payment** and **1.00 USDC per UTC day**
- One approved merchant: `localhost` → the generated seller address
- Treasury Brief at 0.10 USDC is therefore above the cap until an operator raises it

The proof table above includes a Treasury Brief settlement made after temporarily raising the per-call cap to 0.10 and then restoring it to 0.05. The blocked record from the default policy remains in Activity.

A fresh clone starts with an empty Activity ledger. The screenshots in this README come from real testnet runs in this repository.

---

## CLI

The CLI uses its own funded testnet wallet (`CLI_AGENT_SECRET`) and its own local policy/ledger. It is intentionally separate from the hosted console agent, so you can try the local-first flow without touching the dashboard's policy.

```bash
# pay an x402 endpoint
pnpm orbit pay http://localhost:8787/api/paid/market-pulse

# pay an MPP endpoint, machine-readable output
pnpm orbit pay 'http://localhost:8787/api/paid/route-quote?amount=250' --json

# inspect or edit the local mandate
pnpm orbit policy show
pnpm orbit allow https://api.example.com --pay-to G... --label "My API"
pnpm orbit limit --asset USDC --per-payment 0.05 --daily 1.00
pnpm orbit rails --enable x402,mpp
pnpm orbit guard off
pnpm orbit balances
```

`orbit pay` does the same preflight as the console:

1. Sends the request.
2. Decodes either the x402 `PAYMENT-REQUIRED` challenge or the MPP `WWW-Authenticate: Payment` challenge.
3. Checks the allowlist, rail, asset, per-payment cap and today's spend **before creating any credential**.
4. Signs and settles if and only if every check passes.
5. Writes the receipt into `.orbit/ledger.json`. A blocked call exits with code **2** and prints every failing check; no signature or transaction exists.

Two CLI processes cannot race the daily budget: the ledger is guarded by a filesystem lock (`mkdir` lock with stale-owner recovery).

### Stellar CLI plugin

The package exposes two binaries, `orbit` and `stellar-orbit`. The Stellar CLI discovers `stellar-*` executables on `PATH`.

```bash
pnpm build
pnpm link --global      # if your environment allows global links
stellar orbit pay http://localhost:8787/api/paid/route-quote
```

If global linking is blocked (some sandboxes and managed machines), put a symlink on your `PATH` instead:

```bash
pnpm build
mkdir -p "$HOME/.local/bin"
ln -sf "$PWD/dist/bin/index.js" "$HOME/.local/bin/stellar-orbit"
ln -sf "$PWD/dist/bin/index.js" "$HOME/.local/bin/orbit"
export PATH="$HOME/.local/bin:$PATH"
stellar orbit version   # orbit 1.0.0
```

Both paths were checked here. `stellar orbit version` resolves through the real Stellar CLI plugin mechanism.

### What the firewall checks

| # | Check | Detail |
| --- | --- | --- |
| 1 | Guard enabled | Global kill switch. |
| 2 | Rail allowed | x402 and/or MPP. |
| 3 | Merchant allowlisted | **Host and payee address must both match** an allowlist entry. A new endpoint is denied by default. |
| 4 | Asset budgeted | Limit must exist for the exact SEP-41 contract; ticker spoofing cannot inherit a budget. |
| 5 | Per-payment cap | Live 402 amount ≤ per-payment limit. |
| 6 | Daily headroom | Already-settled spend today + this amount ≤ daily limit (UTC day). |
| 7 | Catalog integrity | In the console, the live challenge must match the catalog's rail, asset, payee and price. |

Blocked and failed attempts do **not** count against the daily budget. Only settled payments do. That is deliberate: a firewall refusal should not consume headroom.

The console adds one more guardrail for the demo: it can only pay endpoints in its own catalog, and it applies check 7. The CLI can pay any URL that matches its local allowlist (checks 1–6).

---

## Architecture

```
                    ┌──────────────────────────────────────────────┐
  Browser           │  React + Vite console                        │
  localhost:5173    │  Overview · Playground · Endpoints · Activity │
                    │  Policy · CLI                                 │
                    └───────────────────────┬──────────────────────┘
                                            │ /api (proxy)
                                            ▼
  Agent / CLI ──────► Express API  ─────────────────────────────────────────────
  orbit pay <url>     │  GET  /api/state, /api/activity, /api/balances          │
                      │  PUT  /api/policy, POST /api/policy/reset              │
                      │  POST /api/agent/pay, /api/agent/preflight             │
                      │                                                        │
                      │  Seller side                                            │
                      │   GET /api/paid/market-pulse   x402 0.02 USDC          │
                      │   GET /api/paid/route-quote    MPP  0.01 USDC          │
                      │   GET /api/paid/treasury-brief x402 0.10 USDC (premium)│
                      │                                                        │
                      │  Core                                                   │
                      │   preflightPayment() → evaluatePayment() → sign/settle  │
                      │   x402 client (@x402/stellar)  |  MPP client (@stellar/mpp)
                      │   x402 seller middleware       |  MPP seller (Mppx)      │
                      └───────────────────────┬────────────────────────────────┘
                                              │
                                              ▼
                         x402 facilitator (fees sponsored) / MPP server broadcast
                                              │
                                              ▼
                                    Stellar testnet settlement
```

### Source map

| Path | What it does |
| --- | --- |
| `src/core/payments.ts` | Rail detection, preflight, unified `payWithPolicy`, x402 and MPP clients, receipts. |
| `src/core/policy.ts` | Pure policy evaluator, allowlist matching, daily spend accumulation, default policy. |
| `src/core/store.ts` | Durable state: local JSON file, private Vercel Blob with ETag-guarded writes, or ephemeral memory fallback. |
| `src/core/units.ts` | Exact 7-decimal integer helpers; no floating point for money. |
| `src/core/assets.ts` | Testnet/mainnet USDC/EURC registry; policy limits are keyed by contract id. |
| `src/server/app.ts` | Express API, x402 middleware registration, MPP charge handler, console state/actions. |
| `src/server/endpoints.ts` | Catalog and real Horizon-derived endpoint payloads (DEX Pulse, Route Quote, Treasury Brief). |
| `src/cli/index.ts` | `orbit` CLI and `stellar-orbit` plugin entry, local policy/ledger, file lock. |
| `src/scripts/setup-testnet.ts` | One-command testnet bootstrap. |
| `api/index.ts` | Vercel Function entry that boots the same Express app. |
| `vercel.json` | Vercel build, function, and rewrite configuration. |
| `src/web/` | React landing + console UI. |
| `src/core/__tests__/` | Vitest unit tests for the policy engine and amount helpers. |
| `docs/screenshots/` | Captures from the live Vercel deployment. |

### Why the SDK version is pinned

The app-level dependency is `@stellar/stellar-sdk@15.1.0`. `@stellar/mpp@0.7.1` declares a peer of `@stellar/stellar-sdk@^15.1.0` and its XDR code expects that API. `@x402/stellar@2.34.0` depends on `@stellar/stellar-sdk@^17.4.0` and installs its own nested 17.x copy. pnpm gives each library the SDK version it expects; both suites were tested end to end in this repo.

If you bump the root SDK to 17, MPP settlement will fail with errors like `prepared.toEnvelope(...).v1 is not a function`. Keep the root on 15.x, or migrate `@stellar/mpp` deliberately when a compatible release exists.

### Security and trust model

- **Pre-signature enforcement.** Orbit never sends a credential the policy has not approved. The tests exercise the pure policy evaluator, and the Activity trace records the checks from the same function used by the signing path.
- **Default deny.** Empty allowlist or missing asset budget means every payment is refused.
- **Host + payee matching.** An allowlisted hostname alone is not enough; the receiving address must match too.
- **No floating point.** Amounts are 7-decimal atomic integers from input to signature.
- **Per-wallet ledgers.** The console agent and CLI wallet have separate balances and ledgers, as they would in real deployment.
- **Console has no login.** It is a public testnet demo. Do not expose it as-is with mainnet keys. Admin `/api/*` routes can change policy and spend the console agent's testnet float; the live URL is intentionally open so judges can exercise the Playground.
- **Blob-backed state, signer-enforced budgets.** On Vercel, state lives in a private Blob store. Optimistic ETag checks prevent lost records, but the daily-budget check is still made by the signing process before payment. Two concurrent `/api/agent/pay` calls handled by different function instances could both read the same "spent today" and pass the check. For real money, move the budget reservation into a transactional store/lock and enforce it on-chain.

### What is deliberately *not* claimed

We want judges to be able to separate what is done from what is not:

- **Not a Soroban smart account.** Limits are enforced by the Orbit signer (the hosted agent process or the local CLI), not by an on-chain account policy. The CLI wallet's key is local, and the console agent's key is server-side and never sent to the browser. A true on-chain smart-account policy remains future work.
- **Not audited.** This is hackathon software on testnet.
- **USDC is the only asset funded in the demo.** The registry and policy schema support any SEP-41 token by contract id, but the testnet bootstrap funds USDC. EURC is listed in the registry for completeness, not because the screenshots show a EURC payment.
- **MPP replay protection is per instance.** The MPP seller uses `Store.memory()`. On Vercel each function instance has its own copy and it resets on cold start; for a multi-process production deployment, back it with a shared atomic store (e.g. Redis/Postgres).
- **The console store is not a database.** Locally it is a single JSON file with serialized writes and atomic rename; on Vercel it is a private Blob with ETag-guarded read-modify-write. The in-process payment mutex is not distributed across serverless instances.
- **The console policy and CLI policy are separate files.** Editing one does not edit the other. The README and UI call this out.

---

## Tests and quality checks

```bash
pnpm test          # 16 Vitest tests: policy decisions, UTC rollover, unit math
pnpm typecheck     # strict TypeScript incl. noUnusedLocals / noUnusedParameters
pnpm build         # Vite web build + tsup CLI build
```

The Playground, blocked flow, dry-run flow, Activity expand, Policy save/restore, landing page and mobile layouts were exercised end to end with headless Chrome during development. The same browser run was repeated against the live Vercel deployment (including a real x402 purchase, a blocked premium call, policy persistence and a 390px mobile viewport) with no console errors or horizontal overflow. No browser test suite is committed; the unit tests and the real testnet evidence above are the reproducible checks.

---

## API reference (console / seller)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | none | Liveness and readiness. |
| `GET` | `/api/state` | none | Console state: setup, balances, policy, endpoints, payments, stats. |
| `GET` | `/api/balances` | none | Live Horizon balances for the console agent. |
| `GET` | `/api/activity?status=&rail=&limit=` | none | Filtered activity from the local store. |
| `PUT` | `/api/policy` | none (testnet demo) | Update guard/rails/USDC limits. |
| `POST` | `/api/policy/reset` | none (testnet demo) | Restore the default policy. |
| `POST` | `/api/agent/preflight` | none | Decode a catalog endpoint's 402 and run all policy checks **without signing**. |
| `POST` | `/api/agent/pay` | none | Preflight, check, sign, settle, record and return the outcome. |
| `GET` | `/api/paid/market-pulse` | x402 payment | DEX Pulse: live testnet execution quotes and fee pressure. |
| `GET` | `/api/paid/route-quote` | MPP payment | Route Quote: XLM→USDC quote for 1–10,000 XLM. |
| `GET` | `/api/paid/treasury-brief` | x402 payment | Treasury Brief: agent float, executable rate, fees, attention items. |

Example policy update:

```bash
curl -s -X PUT http://localhost:8787/api/policy \
  -H 'content-type: application/json' \
  -d '{"enabled":true,"rails":["x402","mpp"],"limits":{"USDC":{"perPayment":"0.10","daily":"1.00"}}}'
```

Example unpaid request (shows the 402 challenge headers):

```bash
curl -i http://localhost:8787/api/paid/market-pulse
```

The console-side write routes are intentionally unauthenticated for the testnet demo. See the security note above.

---

## Screenshots

| Overview | Policy |
| --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Policy](docs/screenshots/policy.png) |
| **Activity with expanded checks** | **CLI & Stellar plugin** |
| ![Activity](docs/screenshots/activity.png) | ![CLI](docs/screenshots/cli.png) |
| **Endpoints** | **Playground (blocked)** |
| ![Endpoints](docs/screenshots/endpoints.png) | ![Blocked](docs/screenshots/playground-blocked.png) |

---

## Troubleshooting

**The console shows “Setup required”.** Run `pnpm setup:testnet` and either restart the server or press “check again” after it completes.

**`No testnet XLM→USDC path found`.** The testnet DEX occasionally has thin or moving liquidity. Retry setup, or send testnet USDC from the Circle faucet to the agent and CLI addresses printed by setup. Both need a trustline, which setup already opens.

**`Stellar trustline is missing`.** The payer or seller lacks a USDC trustline. Re-run setup; it opens/testlines idempotently.

**MPP fails with `prepared.toEnvelope(...).v1 is not a function`.** The app-level `@stellar/stellar-sdk` was upgraded to 17. Keep it on 15.x for `@stellar/mpp@0.7.1`. See “Why the SDK version is pinned”.

**x402 returns 402 after payment / facilitator errors.** Check `https://www.x402.org/facilitator/supported` for `stellar:testnet`. You can point `X402_FACILITATOR_URL` at another facilitator that supports Stellar testnet. For custom SEP-41 assets, OpenZeppelin's facilitator is a good option; generate a testnet key and set `X402_FACILITATOR_API_KEY`.

**Port 8787 is already in use.** Stop the old process. If you change `PORT`, also change the Vite proxy target in `vite.config.ts` and `ORBIT_PUBLIC_URL`.

**`stellar orbit` says “unrecognized subcommand”.** `stellar-orbit` is not on `PATH`. See the plugin install section, including the no-global-linking symlink option.

**Global `pnpm link` fails with EPERM.** Use the symlink instructions instead of asking for elevated permissions.

**Vercel shows “Setup required” or an ephemeral empty ledger.** The function is not seeing a Blob store. Connect `orbit-state` to the project in production and make sure `ORBIT_STORE=blob` (or the Blob env vars) are set. Without them, `OrbitStore` intentionally falls back to in-memory state on Vercel instead of writing to a read-only filesystem.

**Vercel function logs `ERR_MODULE_NOT_FOUND` for `/var/task/src/...`.** Backend/core relative imports must keep explicit `.js` extensions because the Vercel Node builder emits ESM files without bundling. Do not remove those extensions.

**A Blob update fails with “Precondition failed: ETag mismatch”.** `get()` exposes the Blob ETag as a weak value (`W/"..."`); `put({ ifMatch })` needs the strong form. `OrbitStore.readBlob()` strips the weak prefix before a conditional write. Keep that behavior.

---

## References

- Stellar docs — [x402 on Stellar](https://developers.stellar.org/docs/build/agentic-payments/x402) and [x402 quickstart](https://developers.stellar.org/docs/build/agentic-payments/x402/quickstart-guide)
- Stellar docs — [MPP on Stellar](https://developers.stellar.org/docs/build/agentic-payments/mpp) and [MPP charge guide](https://developers.stellar.org/docs/build/agentic-payments/mpp/charge-guide)
- Stellar docs — [Built on Stellar x402 facilitator](https://developers.stellar.org/docs/build/agentic-payments/x402/built-on-stellar)
- npm — [`@x402/stellar`](https://www.npmjs.com/package/@x402/stellar), [`@stellar/mpp`](https://www.npmjs.com/package/@stellar/mpp), [`@stellar/stellar-sdk`](https://www.npmjs.com/package/@stellar/stellar-sdk)

## License

MIT. See [LICENSE](LICENSE).
