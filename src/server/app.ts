import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { Horizon } from "@stellar/stellar-sdk";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { paymentMiddleware } from "@x402/express";
import { ExactStellarScheme as ExactStellarServerScheme } from "@x402/stellar/exact/server";
import { Mppx, Store as MppStore } from "mppx/server";
import { stellar as stellarServer } from "@stellar/mpp/charge/server";
import type { AppConfig } from "../core/config.js";
import { getSetupState } from "../core/config.js";
import { ASSETS, findAssetByCode } from "../core/assets.js";
import { OrbitStore } from "../core/store.js";
import { payWithPolicy } from "../core/payments.js";
import { decimalToAtomic, formatAtomic, sumAtomic } from "../core/units.js";
import { hostOfUrl } from "../core/policy.js";
import type { AgentBalances, EndpointCatalogItem, PaymentRecord, Policy } from "../core/types.js";
import { CATALOG, endpointById, endpointUrl, expectedFor, marketPulse, routeQuote, treasuryBrief } from "./endpoints.js";

type StateDependencies = {
  config: AppConfig;
  store: OrbitStore;
};

function nowIso(): string {
  return new Date().toISOString();
}

async function fetchBalances(config: AppConfig, address: string): Promise<AgentBalances> {
  try {
    const server = new Horizon.Server(config.horizonUrl);
    const account = await server.loadAccount(address);
    const assets: Record<string, string> = {};
    for (const asset of ASSETS[config.network]) {
      const line = account.balances.find(
        (balance: any) => balance.asset_code === asset.code && balance.asset_issuer === asset.issuer,
      );
      assets[asset.code] = line ? (line as any).balance : "0";
    }
    const native = account.balances.find((balance: any) => balance.asset_type === "native");
    return {
      address,
      xlm: native ? (native as any).balance : "0",
      assets,
      fetchedAt: nowIso(),
    };
  } catch (error) {
    return {
      address,
      assets: {},
      fetchedAt: nowIso(),
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function summarizeData(data: unknown): unknown {
  if (data === undefined) return undefined;
  if (typeof data === "string") return data.length > 1200 ? `${data.slice(0, 1200)}…` : data;
  try {
    const json = JSON.stringify(data);
    return json.length > 6000 ? JSON.parse(json.slice(0, 6000) + '"') : data;
  } catch {
    return undefined;
  }
}

function buildState({ config, store }: StateDependencies, balances: AgentBalances | null) {
  const setup = getSetupState(config);
  const payments = store.payments;
  const settled = payments.filter((payment) => payment.status === "settled");
  const failed = payments.filter((payment) => payment.status === "failed");
  const blocked = payments.filter((payment) => payment.status === "blocked");
  const totalSettled = sumAtomic(settled.map((payment) => payment.amountAtomic ?? "0"));
  const totalAttempts = settled.length + failed.length;
  const latencies = [...settled, ...failed].map((payment) => payment.latencyMs).filter((value): value is number => typeof value === "number");
  const byRail = { x402: { count: 0, atomic: "0" }, mpp: { count: 0, atomic: "0" } };
  for (const payment of settled) {
    if (payment.rail === "x402" || payment.rail === "mpp") {
      byRail[payment.rail].count += 1;
      byRail[payment.rail].atomic = sumAtomic([byRail[payment.rail].atomic, payment.amountAtomic ?? "0"]);
    }
  }

  return {
    setup: { ...setup, ready: setup.hasAgentKey && setup.hasSeller },
    agent: {
      address: setup.agentAddress,
      balances,
    },
    policy: store.policy,
    assets: ASSETS[config.network],
    endpoints: CATALOG.map((item) => ({
      ...item,
      url: endpointUrl(config, item),
    })),
    payments: payments.slice(0, 80),
    stats: {
      totalSettledAtomic: totalSettled,
      settledCount: settled.length,
      blockedCount: blocked.length,
      failedCount: failed.length,
      totalAttempts,
      successRate: totalAttempts > 0 ? settled.length / totalAttempts : null,
      avgLatencyMs: latencies.length > 0 ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length) : null,
      byRail,
      spentToday: store.spentToday(),
      lastPaymentAt: payments[0]?.createdAt ?? null,
    },
    serverTime: nowIso(),
    networkId: config.networkId,
  };
}

function validatePolicyInput(config: AppConfig, policy: Policy, body: any): Policy {
  if (!body || typeof body !== "object") throw new Error("Policy body must be a JSON object.");
  const next: Policy = { ...policy, merchants: policy.merchants, assetLimits: { ...policy.assetLimits } };
  if (typeof body.enabled === "boolean") next.enabled = body.enabled;
  if (body.rails !== undefined) {
    if (!Array.isArray(body.rails)) throw new Error("rails must be an array.");
    const rails = [...new Set(body.rails)];
    if (rails.some((rail) => rail !== "x402" && rail !== "mpp")) throw new Error("Unknown rail. Use x402 or mpp.");
    next.rails = rails as Policy["rails"];
  }
  if (body.limits !== undefined) {
    if (typeof body.limits !== "object" || Array.isArray(body.limits)) throw new Error("limits must be an object keyed by asset code.");
    for (const [code, raw] of Object.entries<any>(body.limits)) {
      const asset = findAssetByCode(config.network, code);
      if (!asset) throw new Error(`${code} is not a supported asset on ${config.network}.`);
      if (!raw || typeof raw !== "object") throw new Error(`Missing limits for ${code}.`);
      const perPayment = decimalToAtomic(String(raw.perPayment ?? "0"), asset.decimals);
      const daily = decimalToAtomic(String(raw.daily ?? "0"), asset.decimals);
      if (BigInt(perPayment) <= 0n) throw new Error(`${code} per-payment cap must be greater than zero.`);
      if (BigInt(daily) <= 0n) throw new Error(`${code} daily budget must be greater than zero.`);
      if (BigInt(daily) < BigInt(perPayment)) throw new Error(`${code} daily budget cannot be smaller than the per-payment cap.`);
      next.assetLimits[asset.contract] = { perPayment, daily };
    }
  }
  next.version = 1;
  next.updatedAt = nowIso();
  return next;
}

export async function createApp(config: AppConfig, store: OrbitStore): Promise<express.Express> {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Frame-Options", "DENY");
    next();
  });

  // On Vercel the store lives in Blob storage and every warm function can be
  // serving a different snapshot. Pull the latest committed state before any
  // console/admin route. Seller endpoints do not touch the store.
  app.use(async (req, _res, next) => {
    if (!req.path.startsWith("/api") || req.path.startsWith("/api/paid/") || req.path === "/api/health") return next();
    try {
      await store.refresh();
      next();
    } catch (error) {
      next(error);
    }
  });

  const setup = getSetupState(config);
  const ready = setup.hasAgentKey && setup.hasSeller;
  const usdc = findAssetByCode(config.network, "USDC");

  // One payment at a time so a concurrent pair of requests can never both read
  // the same "spent today" snapshot and jointly exceed the daily budget.
  let paymentQueue: Promise<unknown> = Promise.resolve();
  function withPaymentLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = paymentQueue.then(fn, fn);
    paymentQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run as Promise<T>;
  }

  // ---------------------------------------------------------------------------
  // Seller side: paid x402 endpoint
  // ---------------------------------------------------------------------------
  const x402Items = CATALOG.filter((item) => item.rail === "x402");
  const payloadFor = async (id: string, query: any) => {
    if (id === "market-pulse") return marketPulse(config, query);
    if (id === "route-quote") return routeQuote(config, query);
    if (id === "treasury-brief") return treasuryBrief(config, query);
    throw new Error(`No producer for endpoint ${id}`);
  };
  if (ready && config.payTo && usdc) {
    const facilitator = new HTTPFacilitatorClient({
      url: config.x402FacilitatorUrl,
      ...(config.x402FacilitatorApiKey
        ? {
            createAuthHeaders: async () => {
              const headers = { Authorization: `Bearer ${config.x402FacilitatorApiKey}` };
              return { verify: headers, settle: headers, supported: headers };
            },
          }
        : {}),
    });
    const resourceServer = new x402ResourceServer(facilitator).register(config.networkId, new ExactStellarServerScheme());
    const routes: Record<string, any> = {};
    for (const item of x402Items) {
      routes[`GET ${item.path}`] = {
        accepts: {
          scheme: "exact",
          price: { asset: usdc.contract, amount: item.priceAtomic },
          network: config.networkId,
          payTo: config.payTo,
        },
        description: item.description,
        mimeType: "application/json",
        serviceName: "Orbit",
        tags: ["stellar", "x402", "orbit", item.id],
      };
    }
    app.use(paymentMiddleware(routes, resourceServer));
    for (const item of x402Items) {
      app.get(item.path, async (req, res) => {
        res.json(await payloadFor(item.id, req.query));
      });
    }
  } else {
    for (const item of x402Items) {
      app.get(item.path, (_req, res) => {
        res.status(503).json({ error: "Orbit testnet wallet is not configured. Run `pnpm setup:testnet` and restart." });
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Seller side: paid MPP endpoint
  // ---------------------------------------------------------------------------
  const mppItem = endpointById("route-quote")!;
  let mppx: any;
  if (ready && config.payTo && usdc) {
    try {
      mppx = Mppx.create({
        secretKey: config.mppSecretKey,
        methods: [
          stellarServer.charge({
            recipient: config.payTo,
            currency: usdc.contract,
            network: config.networkId,
            rpcUrl: config.rpcUrl,
            store: MppStore.memory(),
          }),
        ],
      });
    } catch (error) {
      console.error("[orbit] MPP seller setup failed:", error);
    }
  }

  app.get(mppItem.path, async (req, res) => {
    if (!mppx) return res.status(503).json({ error: "MPP settlement is not configured. Run `pnpm setup:testnet` and restart." });
    try {
      const headers = new Headers();
      for (const [key, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        if (Array.isArray(value)) value.forEach((entry) => headers.append(key, entry));
        else headers.set(key, value);
      }
      const webRequest = new Request(new URL(req.originalUrl, config.publicUrl).toString(), {
        method: req.method,
        headers,
      });
      const result = await mppx.charge({
        amount: formatAtomic(mppItem.priceAtomic, usdc!.decimals, 7),
        description: "Orbit Route Quote — best XLM→USDC testnet path",
      })(webRequest);
      if (result.status === 402) {
        const challenge = result.challenge;
        challenge.headers.forEach((value: string, key: string) => res.setHeader(key, value));
        res.status(402).send(await challenge.text());
        return;
      }
      const payload = await routeQuote(config, req.query);
      const response = result.withReceipt(Response.json(payload));
      response.headers.forEach((value: string, key: string) => res.setHeader(key, value));
      res.status(response.status).send(await response.text());
    } catch (error) {
      console.error("[orbit] MPP route failed:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : "MPP settlement failed" });
    }
  });

  // ---------------------------------------------------------------------------
  // Console API
  // ---------------------------------------------------------------------------
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "orbit", ready, network: config.networkId, time: nowIso() });
  });

  app.get("/api/state", async (_req, res) => {
    const balances = config.agentAddress ? await fetchBalances(config, config.agentAddress) : null;
    res.json(buildState({ config, store }, balances));
  });

  app.get("/api/balances", async (_req, res) => {
    if (!config.agentAddress) return res.status(503).json({ error: "No agent wallet configured." });
    res.json(await fetchBalances(config, config.agentAddress));
  });

  app.put("/api/policy", async (req, res) => {
    try {
      const next = validatePolicyInput(config, store.policy, req.body);
      const saved = await store.replacePolicy(next);
      res.json({ ok: true, policy: saved });
    } catch (error) {
      res.status(400).json({ ok: false, error: error instanceof Error ? error.message : "Invalid policy." });
    }
  });

  app.post("/api/policy/reset", async (_req, res) => {
    const policy = await store.resetPolicy(config);
    res.json({ ok: true, policy });
  });

  app.post("/api/agent/preflight", async (req, res) => {
    if (!ready || !config.agentKeypair) return res.status(409).json({ ok: false, error: "Setup is incomplete. Run `pnpm setup:testnet`." });
    const item = endpointById(String(req.body?.endpointId ?? ""));
    if (!item) return res.status(404).json({ ok: false, error: "Unknown endpoint." });
    try {
      const url = endpointUrl(config, item);
      const { preflightPayment } = await import("../core/payments.js");
      const preflight = await preflightPayment(url, { method: item.method, headers: { Accept: "application/json" } }, config);
      if (preflight.kind !== "challenge") {
        return res.json({ ok: false, release: preflight.kind, message: preflight.kind === "unsupported" ? preflight.message : "Endpoint answered without a payment challenge." });
      }
      const { evaluatePayment } = await import("../core/policy.js");
      const decision = evaluatePayment(store.policy, preflight.challenge, {
        spentToday: store.spentToday(),
        expected: expectedFor(config, item),
      });
      res.json({ ok: true, challenge: preflight.challenge, decision });
    } catch (error) {
      res.status(502).json({ ok: false, error: error instanceof Error ? error.message : "Preflight failed." });
    }
  });

  app.post("/api/agent/pay", async (req, res) => {
    if (!ready || !config.agentKeypair) {
      return res.status(409).json({ ok: false, error: "Setup is incomplete. Run `pnpm setup:testnet` and restart." });
    }
    const item = endpointById(String(req.body?.endpointId ?? ""));
    if (!item) return res.status(404).json({ ok: false, error: "Unknown endpoint." });
    const url = endpointUrl(config, item);
    const keypair = config.agentKeypair;

    try {
      const result = await withPaymentLock(async () => {
        const outcome = await payWithPolicy({
          url,
          init: { method: item.method, headers: { Accept: "application/json" } },
          config,
          keypair,
          policy: store.policy,
          spentToday: store.spentToday(),
          expected: expectedFor(config, item),
          mode: "auto",
        });
        const record = await recordOutcome(store, config, item, url, outcome);
        return { outcome, record };
      });
      res.json({
        ok: result.outcome.ok,
        kind: result.outcome.kind,
        error: result.outcome.error,
        outcome: {
          rail: result.outcome.rail,
          httpStatus: result.outcome.httpStatus,
          challenge: result.outcome.challenge,
          decision: result.outcome.decision,
          receipt: result.outcome.receipt,
          data: result.outcome.data,
          steps: result.outcome.steps,
          latencyMs: result.outcome.latencyMs,
        },
        record: result.record,
      });
    } catch (error) {
      res.status(500).json({ ok: false, error: error instanceof Error ? error.message : "Payment failed." });
    }
  });

  app.get("/api/activity", (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
    const status = req.query.status as string | undefined;
    const rail = req.query.rail as string | undefined;
    const rows = store.payments
      .filter((payment) => (status ? payment.status === status : true))
      .filter((payment) => (rail ? payment.rail === rail : true))
      .slice(0, limit);
    res.json({ payments: rows, total: store.payments.length });
  });

  // API 404s must stay JSON, never the SPA shell.
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  // ---------------------------------------------------------------------------
  // Built SPA (production / `pnpm start`)
  // ---------------------------------------------------------------------------
  const webDist = path.resolve(process.cwd(), "dist", "web");
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    app.use((req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api")) return next();
      res.sendFile(path.join(webDist, "index.html"));
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[orbit] unhandled error:", error);
    if (res.headersSent) return;
    res.status(500).json({ error: error instanceof Error ? error.message : "Internal server error." });
  });

  return app;
}

async function recordOutcome(
  store: OrbitStore,
  config: AppConfig,
  item: EndpointCatalogItem,
  url: string,
  outcome: Awaited<ReturnType<typeof payWithPolicy>>,
): Promise<PaymentRecord> {
  const challenge = outcome.challenge;
  const merchant = challenge
    ? store.policy.merchants.find((entry) => entry.payTo === challenge.payTo && entry.host === challenge.merchantHost)
    : undefined;
  const status = outcome.kind === "paid" ? "settled" : outcome.kind === "blocked" ? "blocked" : "failed";
  const record: PaymentRecord = {
    id: crypto.randomUUID(),
    createdAt: nowIso(),
    status,
    rail: outcome.rail ?? outcome.challenge?.rail,
    source: "console",
    endpointId: item.id,
    endpointTitle: item.title,
    resourceUrl: url,
    merchantLabel: merchant?.label ?? "Orbit testnet endpoints",
    merchantHost: challenge?.merchantHost ?? hostOfUrl(url),
    payTo: challenge?.payTo ?? config.payTo,
    assetCode: challenge?.assetCode ?? item.assetCode,
    assetContract: challenge?.assetContract ?? findAssetByCode(config.network, item.assetCode)?.contract,
    assetDecimals: challenge?.assetDecimals ?? 7,
    amountAtomic: challenge?.amountAtomic ?? item.priceAtomic,
    transactionHash: outcome.receipt?.transactionHash,
    receiptReference: outcome.receipt?.reference,
    payer: outcome.receipt?.payer ?? config.agentAddress,
    latencyMs: outcome.latencyMs,
    reasons: outcome.decision?.reasons,
    checks: outcome.decision?.checks,
    dataPreview: outcome.ok ? summarizeData(outcome.data) : undefined,
    error: outcome.error,
  };
  await store.addPayment(record);
  return record;
}
