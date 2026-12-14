# Orbit — working notes for agents

Read `README.md` first. This file is for whoever (human or model) is changing the code next.

## What this is

Orbit is a unified **x402 + MPP** checkout with a **pre-signature spending firewall** for AI agents on Stellar. The repository contains:

- a hosted console agent (funded testnet key on the server, policy + ledger in `data/orbit.json`)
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
| `src/core/store.ts` | Durable JSON store for the console. Serialised atomic writes. |
| `src/core/units.ts` | 7-decimal integer helpers. **Never** use JS floats for amounts. |
| `src/server/app.ts` | Express app, x402 middleware, MPP seller, console API, static SPA. |
| `src/server/endpoints.ts` | Catalog + Horizon-derived payloads for the paid endpoints. |
| `src/cli/index.ts` | CLI/plugin entry and local policy/ledger/lock. |
| `src/web/` | Landing page and console. CSS is hand-written in `src/web/styles.css`. |
| `src/scripts/setup-testnet.ts` | Bootstrap. Keep it idempotent. |

## Invariants — do not break these

1. **Check before sign.** Policy evaluation runs before any credential/transaction is created. Blocked calls must never create a transaction hash.
2. **Default deny.** No matching merchant or no asset limit = deny. Merchant matching is `host` + `payTo` together.
3. **Contract-keyed limits.** `policy.assetLimits` is keyed by SEP-41 contract id, never by ticker. An unknown contract must not inherit a USDC budget.
4. **Atomic amounts.** Amounts are decimal strings in atomic units. Human input is converted with `decimalToAtomic`. No arithmetic with `Number` for money.
5. **Daily counts settled only.** Blocked/failed attempts do not consume the daily budget. The UTC day boundary is in `spentTodayByAsset`.
6. **No budget races in the console.** `POST /api/agent/pay` runs through `withPaymentLock` inside one process.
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

## Testing checklist for meaningful changes

- `pnpm typecheck && pnpm test && pnpm build`
- **Blocked path:** use Treasury Brief with default policy (0.10 > 0.05). Confirm no signature/tx, 1 failing check.
- **x402 success:** DEX Pulse from Playground or `pnpm orbit pay` with a funded key. Confirm tx hash on Horizon.
- **MPP success:** Route Quote from Playground or CLI. Confirm `Payment-Receipt` reference.
- **Cap change:** raise per-payment to 0.10 via API/Policy UI, pay Treasury Brief, restore 0.05.
- **CLI:** `orbit guard off` → pay → exit code 2, then `orbit guard on`.
- **Mobile:** check `/`, `/app`, `/app/playground`, `/app/policy`, `/app/cli` at 390px for horizontal overflow. The CLI transcript is the easiest component to blow out a grid; keep `min-width: 0` and `overflow: hidden` on those panels.

Live calls cost testnet USDC only and take roughly 5–13 seconds. Don't run loops that spend repeatedly unless you mean to alter the demo store.

## Local data

- Console store: `data/orbit.json` — policy + latest 300 records.
- CLI policy: `.orbit/policy.json`; CLI ledger: `.orbit/ledger.json`; lock: `.orbit/ledger.lock`.
- To start clean: stop the server, `rm -rf data .orbit`, run `pnpm setup:testnet`, start again.
- `pnpm setup:testnet` reuses existing keys unless `--force`; if the console store exists it updates the `mer_orbit` merchant to the current seller/host.

## Style

- UI: dark ink/green field, lime accent, Space Grotesk + Instrument Serif italics + IBM Plex Mono. Keep copy direct and honest; no inflated claims.
- Server/CLI output: monospace, short lines, real values, no fake mocks.
- If you add an icon import from lucide, check the installed version exports it.
