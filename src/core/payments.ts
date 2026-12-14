import { Keypair, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { Challenge, Receipt as MppReceipt } from "mppx";
import { Mppx } from "mppx/client";
import { stellar as stellarClient } from "@stellar/mpp/charge/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { x402Client, x402HTTPClient } from "@x402/fetch";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme as ExactStellarClientScheme } from "@x402/stellar/exact/client";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";
import type { AppConfig } from "./config.js";
import { assetFromContract, findAsset } from "./assets.js";
import { formatFixed } from "./units.js";
import { hostOfUrl } from "./policy.js";
import type {
  EngineStep,
  NetworkId,
  PaymentChallenge,
  PaymentReceipt,
  Policy,
  PolicyDecision,
} from "./types.js";
import type { ExpectedTerms } from "./policy.js";
import { evaluatePayment } from "./policy.js";

export type RequestInitLike = {
  method?: string;
  headers?: HeadersInit;
  body?: string;
};

export type PreflightResult =
  | {
      kind: "challenge";
      rail: "x402";
      response: Response;
      challenge: PaymentChallenge;
      paymentRequired: PaymentRequired;
      requirement: PaymentRequirements;
    }
  | {
      kind: "challenge";
      rail: "mpp";
      response: Response;
      challenge: PaymentChallenge;
      mppChallenge: Challenge.Challenge;
    }
  | { kind: "free"; response: Response; status: number; data: unknown; text: string }
  | { kind: "unsupported"; response: Response; status: number; message: string; text: string };

export type PayMode = "auto" | "x402" | "mpp";

export type PayArgs = {
  url: string;
  init?: RequestInitLike;
  config: AppConfig;
  keypair: Keypair;
  policy: Policy;
  /** Atomic settled spend today, keyed by asset contract. */
  spentToday: Record<string, string>;
  expected?: ExpectedTerms;
  mode?: PayMode;
  now?: Date;
};

export type PayOutcome = {
  ok: boolean;
  kind: "paid" | "free" | "blocked" | "error";
  httpStatus: number;
  rail?: "x402" | "mpp";
  challenge?: PaymentChallenge;
  decision?: PolicyDecision;
  receipt?: PaymentReceipt;
  data?: unknown;
  text?: string;
  steps: EngineStep[];
  error?: string;
  latencyMs: number;
};

function nowIso() {
  return new Date().toISOString();
}

function step(
  steps: EngineStep[],
  id: string,
  label: string,
  status: EngineStep["status"],
  detail: string,
  durationMs?: number,
): void {
  steps.push({ id, label, status, detail, at: nowIso(), durationMs });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Makes the unpaid request and decodes whichever 402 challenge the endpoint returned. */
export async function preflightPayment(
  url: string,
  init: RequestInitLike | undefined,
  config: AppConfig,
): Promise<PreflightResult> {
  const response = await fetch(url, {
    method: init?.method ?? "GET",
    headers: init?.headers,
    body: init?.body,
    redirect: "follow",
  });

  if (response.status !== 402) {
    const text = await response.text();
    if (!response.ok) {
      return {
        kind: "unsupported",
        response,
        status: response.status,
        message: `Endpoint returned HTTP ${response.status} without a payment challenge.`,
        text,
      };
    }
    return { kind: "free", response, status: response.status, data: parseBody(text, response.headers.get("content-type")), text };
  }

  const finalUrl = response.url || url;
  const x402Header = response.headers.get("payment-required");
  const wwwAuthenticate = response.headers.get("www-authenticate") ?? "";

  if (x402Header) {
    const paymentRequired = decodePaymentRequiredHeader(x402Header);
    const requirement = pickX402Requirement(paymentRequired, config.networkId);
    if (!requirement) {
      return {
        kind: "unsupported",
        response,
        status: 402,
        message: `Endpoint asks for x402 on ${paymentRequired.accepts.map((a) => a.network).join(", ") || "an unknown network"}; this wallet only signs for ${config.networkId}.`,
        text: await response.text(),
      };
    }
    return {
      kind: "challenge",
      rail: "x402",
      response,
      challenge: challengeFromX402(paymentRequired, requirement, finalUrl, config),
      paymentRequired,
      requirement,
    };
  }

  if (wwwAuthenticate && Challenge.hasPaymentScheme(wwwAuthenticate)) {
    const challenges = Challenge.fromResponseList(response);
    const chosen = challenges.find((item) => item.method === "stellar" && item.intent === "charge") ?? challenges[0];
    if (!chosen) {
      return { kind: "unsupported", response, status: 402, message: "The MPP challenge did not contain a supported payment method.", text: await readTextSafe(response) };
    }
    if (chosen.method !== "stellar" || chosen.intent !== "charge") {
      return {
        kind: "unsupported",
        response,
        status: 402,
        message: `This endpoint asks for MPP ${chosen.method}/${chosen.intent}; Orbit currently settles MPP charge intents in Stellar tokens.`,
        text: await readTextSafe(response),
      };
    }
    return {
      kind: "challenge",
      rail: "mpp",
      response,
      challenge: challengeFromMpp(chosen, finalUrl, config),
      mppChallenge: chosen,
    };
  }

  return {
    kind: "unsupported",
    response,
    status: 402,
    message: "This endpoint returned 402 but no x402 PAYMENT-REQUIRED or MPP WWW-Authenticate challenge.",
    text: await readTextSafe(response),
  };
}

function pickX402Requirement(paymentRequired: PaymentRequired, networkId: NetworkId): PaymentRequirements | undefined {
  return paymentRequired.accepts.find((candidate) => candidate.network === networkId && candidate.scheme === "exact") ?? paymentRequired.accepts.find((candidate) => candidate.network === networkId);
}

function challengeFromX402(paymentRequired: PaymentRequired, requirement: PaymentRequirements, finalUrl: string, config: AppConfig): PaymentChallenge {
  const asset = findAsset(config.network, requirement.asset) ?? assetFromContract(config.network, requirement.asset);
  return {
    rail: "x402",
    resourceUrl: paymentRequired.resource?.url || finalUrl,
    scheme: requirement.scheme,
    network: requirement.network,
    networkName: config.network,
    networkId: config.networkId,
    assetContract: requirement.asset,
    assetCode: asset.code,
    assetDecimals: asset.decimals,
    amountAtomic: requirement.amount,
    payTo: requirement.payTo,
    merchantHost: hostOfUrl(finalUrl),
    description: paymentRequired.resource?.description,
    maxTimeoutSeconds: requirement.maxTimeoutSeconds,
    raw: paymentRequired,
  };
}

function challengeFromMpp(chosen: Challenge.Challenge, finalUrl: string, config: AppConfig): PaymentChallenge {
  const request = chosen.request as {
    amount?: string;
    currency?: string;
    recipient?: string;
    description?: string;
    methodDetails?: { network?: string };
  };
  const asset = findAsset(config.network, request.currency ?? "") ?? assetFromContract(config.network, request.currency ?? "");
  return {
    rail: "mpp",
    resourceUrl: finalUrl,
    scheme: `${chosen.method}/${chosen.intent}`,
    network: request.methodDetails?.network ?? config.networkId,
    networkName: config.network,
    networkId: config.networkId,
    assetContract: request.currency ?? "",
    assetCode: asset.code,
    assetDecimals: asset.decimals,
    amountAtomic: request.amount ?? "0",
    payTo: request.recipient ?? "",
    merchantHost: hostOfUrl(finalUrl),
    description: chosen.description ?? request.description,
    challengeId: chosen.id,
    raw: chosen,
  };
}

/**
 * Preflight → policy firewall → sign → settle → receipt. The predicate is
 * checked against the exact first 402 response that is subsequently paid.
 */
export async function payWithPolicy(args: PayArgs): Promise<PayOutcome> {
  const started = Date.now();
  const steps: EngineStep[] = [];
  const mode = args.mode ?? "auto";
  let preflight: PreflightResult | undefined;

  step(steps, "request", "Request resource", "info", `GET ${args.url}`);
  try {
    preflight = await preflightPayment(args.url, args.init, args.config);
  } catch (error) {
    step(steps, "request_failed", "Request resource", "error", errorMessage(error));
    return { ok: false, kind: "error", httpStatus: 0, steps, error: errorMessage(error), latencyMs: Date.now() - started };
  }

  if (preflight.kind === "free") {
    step(steps, "free", "No payment required", "ok", `Endpoint answered HTTP ${preflight.status} without a 402.`);
    return {
      ok: true,
      kind: "free",
      httpStatus: preflight.status,
      data: preflight.data,
      text: preflight.text,
      steps,
      latencyMs: Date.now() - started,
    };
  }

  if (preflight.kind === "unsupported") {
    step(steps, "challenge_failed", "Read payment challenge", "error", preflight.message);
    return {
      ok: false,
      kind: "error",
      httpStatus: preflight.status,
      text: preflight.text,
      steps,
      error: preflight.message,
      latencyMs: Date.now() - started,
    };
  }

  if (preflight.rail !== mode && mode !== "auto") {
    const message = `Endpoint requested ${preflight.rail.toUpperCase()}, but this call was pinned to ${mode.toUpperCase()}.`;
    step(steps, "challenge_failed", "Read payment challenge", "error", message);
    return { ok: false, kind: "error", httpStatus: 402, challenge: preflight.challenge, steps, error: message, latencyMs: Date.now() - started };
  }

  const challenge = preflight.challenge;
  step(
    steps,
    "challenge",
    "402 challenge decoded",
    "ok",
    `${challenge.rail.toUpperCase()} · ${challenge.network} · ${formatFixed(challenge.amountAtomic, challenge.assetDecimals, 4, 2)} ${challenge.assetCode} → ${short(challenge.payTo)}`,
  );

  const decision = evaluatePayment(args.policy, challenge, {
    spentToday: args.spentToday,
    expected: args.expected,
    now: args.now,
  });

  if (!decision.allowed) {
    step(steps, "policy_blocked", "Policy firewall", "blocked", decision.reasons[0] ?? "Blocked by policy.");
    return {
      ok: false,
      kind: "blocked",
      httpStatus: 402,
      rail: preflight.rail,
      challenge,
      decision,
      steps,
      error: decision.reasons.join(" "),
      latencyMs: Date.now() - started,
    };
  }
  step(steps, "policy_passed", "Policy firewall", "ok", `${decision.checks.length} checks passed. Nothing signed yet.`);

  try {
    const settled =
      preflight.rail === "x402"
        ? await settleX402(args, preflight, challenge, steps)
        : await settleMpp(args, challenge, steps);
    return { ...settled, decision, latencyMs: Date.now() - started };
  } catch (error) {
    const message = errorMessage(error);
    step(steps, "payment_failed", "Sign & settle", "error", message);
    return {
      ok: false,
      kind: "error",
      httpStatus: 0,
      rail: preflight.rail,
      challenge,
      decision,
      steps,
      error: message,
      latencyMs: Date.now() - started,
    };
  }
}

async function settleX402(
  args: PayArgs,
  preflight: Extract<PreflightResult, { kind: "challenge"; rail: "x402" }>,
  challenge: PaymentChallenge,
  steps: EngineStep[],
): Promise<Omit<PayOutcome, "decision" | "latencyMs">> {
  const { config, keypair, policy } = args;
  const signer = createEd25519Signer(keypair.secret(), config.networkId);
  const client = x402Client.fromConfig({
    schemes: [
      {
        network: config.networkId,
        client: new ExactStellarClientScheme(signer, {
          url: config.rpcUrl,
          horizonUrl: config.horizonUrl,
        }),
      },
    ],
    spendControls: {
      maxAmountPerPayment: false,
      allowedAssets: Object.entries(policy.assetLimits).map(([asset, limit]) => ({
        network: config.networkId,
        asset,
        maxAmountPerPayment: limit.perPayment,
      })),
    },
  });
  const httpClient = new x402HTTPClient(client);
  let paymentPayload = await httpClient.createPaymentPayload(preflight.paymentRequired);

  // x402's public testnet facilitator rejects high max-fee envelopes. Keep
  // SorobanData but pin the envelope fee, as recommended by the Stellar docs.
  if (config.network === "testnet" && typeof paymentPayload.payload.transaction === "string") {
    try {
      const tx = new Transaction(paymentPayload.payload.transaction, config.networkPassphrase);
      // The XDR helpers expose union arms as properties in the v17 SDK.
      const envelope = tx.toEnvelope() as any;
      if (envelope.type === "envelopeTypeTx") {
        const txExt = envelope.value?.tx?.ext;
        const sorobanData = txExt?.type === "sorobanData" ? txExt.value : undefined;
        if (sorobanData) {
          paymentPayload = {
            ...paymentPayload,
            payload: {
              ...paymentPayload.payload,
              transaction: TransactionBuilder.cloneFrom(tx, {
                fee: "1",
                sorobanData,
                networkPassphrase: config.networkPassphrase,
              })
                .build()
                .toXDR(),
            },
          };
        }
      }
    } catch {
      // If the payload shape changes upstream, fall back to the official default.
    }
  }

  const paymentHeaders = httpClient.encodePaymentSignatureHeader(paymentPayload);
  const headers = new Headers(args.init?.headers);
  for (const [key, value] of Object.entries(paymentHeaders)) headers.set(key, value);
  step(steps, "signing", "Authorize payment", "info", `Signed one x402 auth entry for ${formatFixed(challenge.amountAtomic, challenge.assetDecimals, 4, 2)} ${challenge.assetCode}.`);

  const paidResponse = await fetch(args.url, {
    method: args.init?.method ?? "GET",
    headers,
    body: args.init?.body,
    redirect: "follow",
  });
  const text = await paidResponse.text();
  const data = parseBody(text, paidResponse.headers.get("content-type"));

  let receipt: PaymentReceipt | undefined;
  try {
    const settleResponse = httpClient.getPaymentSettleResponse((name) => paidResponse.headers.get(name));
    if (settleResponse?.success) {
      receipt = {
        rail: "x402",
        transactionHash: settleResponse.transaction,
        payer: settleResponse.payer,
        network: settleResponse.network,
        raw: settleResponse,
      };
    }
  } catch {
    receipt = undefined;
  }

  if (paidResponse.status !== 200) {
    const message = extractErrorMessage(data, text, `Endpoint answered HTTP ${paidResponse.status} after payment authorisation.`);
    step(steps, "payment_failed", "Settle on Stellar", "error", message);
    return { ok: false, kind: "error", httpStatus: paidResponse.status, rail: "x402", challenge, receipt, data, text, steps, error: message };
  }
  if (!receipt) {
    const message = "Endpoint returned 200 but no successful PAYMENT-RESPONSE settlement header.";
    step(steps, "payment_failed", "Settle on Stellar", "error", message);
    return { ok: false, kind: "error", httpStatus: paidResponse.status, rail: "x402", challenge, data, text, steps, error: message };
  }

  step(steps, "settled", "Settled on Stellar", "ok", `x402 transfer confirmed · tx ${short(receipt.transactionHash ?? "unknown")}`);
  return { ok: true, kind: "paid", httpStatus: paidResponse.status, rail: "x402", challenge, receipt, data, text, steps };
}

async function settleMpp(
  args: PayArgs,
  challenge: PaymentChallenge,
  steps: EngineStep[],
): Promise<Omit<PayOutcome, "decision" | "latencyMs">> {
  const { config, keypair } = args;
  let hashFromProgress: string | undefined;
  const client = Mppx.create({
    polyfill: false,
    methods: [
      stellarClient.charge({
        keypair,
        mode: "pull",
        rpcUrl: config.rpcUrl,
        decimals: challenge.assetDecimals,
        onProgress(event) {
          if (event.type === "paid" || event.type === "confirming") hashFromProgress = event.hash;
        },
      }),
    ],
    onChallenge: async (received) => {
      if (received.method !== "stellar" || received.intent !== "charge") return false;
      // The MPP client re-requests before paying, so its challenge id differs.
      // Make sure the challenge it is about to sign for still names the same
      // amount, asset, network and payee that policy approved.
      const request = received.request as {
        amount?: string;
        currency?: string;
        recipient?: string;
        methodDetails?: { network?: string };
      };
      if ((request.currency ?? "") !== challenge.assetContract) return false;
      if ((request.recipient ?? "") !== challenge.payTo) return false;
      if (BigInt(request.amount ?? "0") > BigInt(challenge.amountAtomic)) return false;
      if ((request.methodDetails?.network ?? config.networkId) !== config.networkId) return false;
      return undefined;
    },
  });

  step(steps, "signing", "Authorize payment", "info", `Building a Soroban SAC transfer for ${formatFixed(challenge.amountAtomic, challenge.assetDecimals, 4, 2)} ${challenge.assetCode}.`);
  const paidResponse = await client.fetch(args.url, {
    method: args.init?.method ?? "GET",
    headers: args.init?.headers,
    body: args.init?.body,
    redirect: "follow",
  });
  const text = await paidResponse.text();
  const data = parseBody(text, paidResponse.headers.get("content-type"));

  let receipt: PaymentReceipt | undefined;
  try {
    const parsed = MppReceipt.fromResponse(paidResponse);
    receipt = { rail: "mpp", reference: parsed.reference, transactionHash: isTxHash(parsed.reference) ? parsed.reference : undefined, raw: parsed };
  } catch {
    receipt = undefined;
  }
  if (!receipt && hashFromProgress) {
    receipt = { rail: "mpp", reference: hashFromProgress, transactionHash: isTxHash(hashFromProgress) ? hashFromProgress : undefined };
  }

  if (paidResponse.status !== 200) {
    const message = extractErrorMessage(data, text, `Endpoint answered HTTP ${paidResponse.status} after payment authorisation.`);
    step(steps, "payment_failed", "Settle on Stellar", "error", message);
    return { ok: false, kind: "error", httpStatus: paidResponse.status, rail: "mpp", challenge, receipt, data, text, steps, error: message };
  }
  if (!receipt) {
    const message = "Endpoint returned 200 but no Payment-Receipt header.";
    step(steps, "payment_failed", "Settle on Stellar", "error", message);
    return { ok: false, kind: "error", httpStatus: paidResponse.status, rail: "mpp", challenge, data, text, steps, error: message };
  }

  step(steps, "settled", "Settled on Stellar", "ok", `MPP charge confirmed · tx ${short(receipt.transactionHash ?? receipt.reference ?? "unknown")}`);
  return { ok: true, kind: "paid", httpStatus: paidResponse.status, rail: "mpp", challenge, receipt, data, text, steps };
}

function parseBody(text: string, contentType: string | null): unknown {
  if (contentType?.includes("application/json")) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  return text;
}

function extractErrorMessage(data: unknown, text: string, fallback: string): string {
  if (typeof data === "object" && data !== null) {
    const candidate = data as { error?: unknown; message?: unknown; detail?: unknown };
    for (const key of ["error", "message", "detail"] as const) {
      if (typeof candidate[key] === "string" && candidate[key]) return candidate[key] as string;
    }
  }
  if (text && text.length < 300) return `${fallback} ${text}`;
  return fallback;
}

function isTxHash(value: string | undefined): value is string {
  return Boolean(value && /^[0-9a-fA-F]{64}$/.test(value));
}

async function readTextSafe(response: Response): Promise<string> {
  try {
    return await response.text();
  } catch {
    return "";
  }
}

function short(value: string | undefined): string {
  if (!value) return "—";
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;
}
