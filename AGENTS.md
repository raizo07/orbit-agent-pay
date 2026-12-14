# Orbit — working notes for agents

Read `README.md` first. This file is for whoever (human or model) is changing the code next.

## What this is

Orbit is a unified **x402 + MPP** checkout with a **pre-signature spending firewall** for AI agents on Stellar. The repository contains:

- a hosted console agent (funded testnet key on the server, policy + ledger in `data/orbit.json` locally or a private Vercel Blob in production)
- a local CLI wallet (`CLI_AGENT_SECRET`, policy + ledger in `.orbit/`)
- two seller rails in the same Express process: x402 middleware and an MPP charge handler
- a React/Vite console and landing page

The site copy says "agent wallet" and "guard"; the enforcement boundary is the **Orbit signer**, not an on-chain smart account. Do not describe it as a smart account.

## Commands

```bash
pnpm install
pnpm setup:testnet        # creates/reuses funded keys, writes .env.local and .orbit/policy.json
pnpm dev                  # API :8787 + Vite :5173 (the one command for judges)
pnpm build                # web -> dist/web, CLI -> dist/bin/index.js
pnpm start                # production-style server on :8787 serving dist/web
pnpm test                 # Vitest
pnpm typecheck            # tsc --noEmit (strict + noUnusedLocals/Parameters)
pnpm orbit <command>      # run CLI from source
```

The server prints a "Setup required" screen rather than crashing if `.env.local` is missing. Run setup before judging a fresh clone.

## Layout

| Path | Notes |
| --- | --- |
| `src/core/payments.ts` | Unified preflight + pay engine. Both rails and both clients live here. |
| `src/core/policy.ts` | Pure policy evaluator. All money checks happen here. Keep it deterministic and free of I/O. |
| `src/core/store.ts` | Durable console state: local JSON file, private Vercel Blob with ETag CAS, or ephemeral memory. |
| `src/core/units.ts` | 7-decimal integer helpers. **Never** use JS floats for amounts. |
| `src/server/app.ts` | Express app, x402 middleware, MPP seller, console API, static SPA. |
| `src/server/endpoints.ts` | Catalog + Horizon-derived payloads for the paid endpoints. |
| `src/cli/index.ts` | CLI/plugin entry and local policy/ledger/lock. |
| `src/web/` | Landing page and console. CSS is hand-written in `src/web/styles.css`. |
| `src/scripts/setup-testnet.ts` | Bootstrap. Keep it idempotent. |
| `api/index.ts` | Vercel Function entry. Must boot the same `createApp()` as local. |
| `vercel.json` | Vercel build/output/rewrite/function config. |

## Invariants — do not break these

1. **Check before sign.** Policy evaluation runs before any credential/transaction is created. Blocked calls must never create a transaction hash.
2. **Default deny.** No matching merchant or no asset limit = deny. Merchant matching is `host` + `payTo` together.
3. **Contract-keyed limits.** `policy.assetLimits` is keyed by SEP-41 contract id, never by ticker. An unknown contract must not inherit a USDC budget.
4. **Atomic amounts.** Amounts are decimal strings in atomic units. Human input is converted with `decimalToAtomic`. No arithmetic with `Number` for money.
5. **Daily counts settled only.** Blocked/failed attempts do not consume the daily budget. The UTC day boundary is in `spentTodayByAsset`.
6. **No budget races in one console process.** `POST /api/agent/pay` runs through `withPaymentLock`. This lock is in-process only; it does not coordinate separate serverless instances on Vercel.
7. **Separate wallets/ledgers.** Console and CLI are intentionally separate. Do not silently make them share a policy or ledger.
8. **No secrets in git/logs/UI.** `.env.local`, `.orbit/`, `data/` and `dist/` stay ignored. Never print secret keys.

## Adding or changing a paid endpoint

1. Add an entry to `CATALOG` in `src/server/endpoints.ts` with `id`, `path`, `rail`, `priceAtomic`, `assetCode`, icon/accent and copy.
2. Add a payload producer and dispatch it in `createApp`'s `payloadFor`.
3. For x402 it is registered automatically from `CATALOG`; for MPP add the handler branch (currently `route-quote` is the only MPP endpoint).
4. Keep the `priceAtomic` in the catalog equal to the middleware price, otherwise check 7 (`challenge_integrity`) will block it.
5. Links to the playground must use `/app/playground?endpoint=<id>` (the Playground reads the `endpoint` query param).

## Policy UI rules

- The console edits **USDC** limits only. `buildLimits` includes any registered asset already present in `policy.assetLimits`, but the UI is designed around USDC.
- Do not auto-reset the Policy form from every `state` refresh. The `useEffect` is keyed on `state.policy.updatedAt` so polling does not erase what the user is typing.
- `policy.assetLimits` is merged server-side; omitting an asset from a PUT preserves it.
- `/api/policy` has no authentication. This is a testnet demo. Do not expose it with real funds.

## SDK pin (important)

Root dependency: `@stellar/stellar-sdk@15.1.0`.
`@stellar/mpp@0.7.1` needs SDK 15's XDR API. `@x402/stellar@2.34.0` brings its own nested SDK 17.x. Both rails pass end-to-end with this split.

**Do not run `pnpm add @stellar/stellar-sdk@latest` at the root.** MPP will fail with `prepared.toEnvelope(...).v1 is not a function`. If a newer `@stellar/mpp` supports SDK 17, migrate deliberately and test both rails on testnet.

## Vercel deployment

Production: <https://orbit-agent-pay.vercel.app> (Vercel project `orbit-agent-pay`, team `agada-gabriels-projects`, linked locally in `.vercel/`).

How it is wired:

- `vercel.json` sets `framework: null`, builds `dist/web`, serves that as the output directory, and routes `/api/:path*` to the single `api/index.ts` function via a rewrite. The rewrite carries the original path as `?__orbit_path=...`; `api/index.ts` restores it before Express sees the request. SPA routes fall back to `/index.html`.
- The function is the same Express app as local. Vercel's Node builder leaves relative imports in ESM files, so **all backend/core relative imports must keep their `.js` extensions**. If you add a new backend module, import it with `.js` too.
- State: production uses a private Vercel Blob (`orbit-state`, connected to the project all three envs with a static RW token). `OrbitStore` activates Blob mode when `BLOB_READ_WRITE_TOKEN` or `BLOB_STORE_ID` is present, and `ORBIT_STORE=blob` is set in Production. Without Blob it falls back to memory on Vercel instead of writing to the read-only filesystem.
- `get()` returns a weak ETag (`W/"..."`); `put({ ifMatch })` wants the strong value. `readBlob()` strips `W/` before conditional writes. The conditional-write retry loop is what prevents concurrent serverless writers from losing receipts; keep it.
- The canonical URL is resolved from `VERCEL_PROJECT_PRODUCTION_URL` (production) or `VERCEL_URL` (other envs) when `ORBIT_PUBLIC_URL` is unset. Do not set `ORBIT_PUBLIC_URL` to localhost in Vercel.
- The Vercel build prints TypeScript diagnostics for the function (the builder resolves some Node types differently from `pnpm typecheck`), but the deploy completes. Local `pnpm typecheck` is authoritative.
- Function runtime is Vercel's current Node (nodejs26.x at the time of writing); max duration is 60s.
- Git repo is public at <https://github.com/raizo07/orbit-agent-pay>. The repo is connected to the Vercel project's Git integration (production branch `main`), so pushing to `main` triggers production deployments automatically. Other branches/PRs create preview deployments, which do not have the production app secrets and should be treated as UI-only unless env vars are added deliberately.

Useful local commands (this environment needs the project-local Vercel config because the home config is read-only):

```bash
VC="env npm_config_cache=/tmp/npm-cache npx --yes vercel@latest -Q $PWD/.vercel-config --scope agada-gabriels-projects"
$VC deploy --prod --yes
$VC logs orbit-agent-pay.vercel.app --json
$VC env set --file ./production.env --environment production --force
```

Do not commit `.env.local`, `.vercel/`, `.vercel-config/`, `data/` or `.orbit/`. Production secrets live only in Vercel env vars. Production state lives in Blob; changing local `data/orbit.json` does not change the live demo.

## Testing checklist for meaningful changes

- `pnpm typecheck && pnpm test && pnpm build`
- **Blocked path:** use Treasury Brief with default policy (0.10 > 0.05). Confirm no signature/tx, 1 failing check.
- **x402 success:** DEX Pulse from Playground or `pnpm orbit pay` with a funded key. Confirm tx hash on Horizon.
- **MPP success:** Route Quote from Playground or CLI. Confirm `Payment-Receipt` reference.
- **Cap change:** raise per-payment to 0.10 via API/Policy UI, pay Treasury Brief, restore 0.05.
- **CLI:** `orbit guard off` → pay → exit code 2, then `orbit guard on`.
- **Mobile:** check `/`, `/app`, `/app/playground`, `/app/policy`, `/app/cli` at 390px for horizontal overflow. The CLI transcript is the easiest component to blow out a grid; keep `min-width: 0` and `overflow: hidden` on those panels.
- **Live Vercel smoke (read-only unless you mean to spend):** `GET /api/health`, `GET /api/state`, unbilled 402 on `/api/paid/market-pulse`, static `/app/playground` -> 200, and one Playground dry-run. A real payment should only be made when you intend to add a record to the production Blob.

Live calls cost testnet USDC only and take roughly 5–13 seconds. Don't run loops that spend repeatedly unless you mean to alter the demo store.

## Local data

- Console store locally: `data/orbit.json` — policy + latest 300 records.
- Console store on Vercel: private Blob `orbit/state.json` in store `orbit-state` (`store_57vYwv0x4B6qeKNU`), same shape.
- CLI policy: `.orbit/policy.json`; CLI ledger: `.orbit/ledger.json`; lock: `.orbit/ledger.lock`.
- To start clean: stop the server, `rm -rf data .orbit`, run `pnpm setup:testnet`, start again.
- `pnpm setup:testnet` reuses existing keys unless `--force`; if the console store exists it updates the `mer_orbit` merchant to the current seller/host.

## Style

- UI: dark ink/green field, lime accent, Space Grotesk + Instrument Serif italics + IBM Plex Mono. Keep copy direct and honest; no inflated claims.
- Server/CLI output: monospace, short lines, real values, no fake mocks.
- If you add an icon import from lucide, check the installed version exports it.
