import { assetFromContract, findAsset, findAssetByCode } from "./assets.js";
import { compareAtomic, formatFixed, subtractAtomic, utcDayKey } from "./units.js";
import type {
  AssetLimit,
  Merchant,
  NetworkName,
  PaymentChallenge,
  PaymentRecord,
  Policy,
  PolicyCheck,
  PolicyDecision,
} from "./types.js";

export type ExpectedTerms = {
  rail: PaymentChallenge["rail"];
  assetContract: string;
  /** Maximum acceptable atomic amount, usually the catalog price. */
  amountAtomic: string;
  payTo: string;
};

export type PolicyContext = {
  /** Atomic settled spend today, keyed by asset contract. */
  spentToday: Record<string, string>;
  now?: Date;
  expected?: ExpectedTerms;
};

export function makeDefaultPolicy(merchants: Merchant[], assetLimits: Record<string, AssetLimit>): Policy {
  return {
    version: 1,
    enabled: true,
    rails: ["x402", "mpp"],
    assetLimits,
    merchants,
    updatedAt: new Date().toISOString(),
  };
}

export function defaultAssetLimits(network: NetworkName): Record<string, AssetLimit> {
  const usdc = findAssetByCode(network, "USDC");
  if (!usdc) return {};
  // 0.05 USDC per payment, 1.00 USDC per UTC day.
  return {
    [usdc.contract]: { perPayment: "500000", daily: "10000000" },
  };
}

export function normalizeHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/\.$/, "");
}

export function hostOfUrl(url: string): string {
  try {
    return normalizeHost(new URL(url).hostname);
  } catch {
    return "";
  }
}

export function merchantForUrl(url: string, payTo: string, label: string): Merchant {
  return {
    id: `mer_${Math.random().toString(36).slice(2, 10)}`,
    label,
    host: hostOfUrl(url),
    payTo,
    createdAt: new Date().toISOString(),
  };
}

export function spentTodayByAsset(payments: PaymentRecord[], now: Date = new Date()): Record<string, string> {
  const today = utcDayKey(now);
  const totals: Record<string, string> = {};
  for (const payment of payments) {
    if (payment.status !== "settled" || !payment.assetContract || !payment.amountAtomic) continue;
    if (utcDayKey(payment.createdAt) !== today) continue;
    totals[payment.assetContract] = (BigInt(totals[payment.assetContract] ?? "0") + BigInt(payment.amountAtomic)).toString();
  }
  return totals;
}

export function limitFor(policy: Policy, assetContract: string): AssetLimit | undefined {
  return policy.assetLimits[assetContract];
}

/**
 * The pre-signature firewall. Every check is deterministic and runs before a
 * credential is created. The function never mutates policy or activity.
 */
export function evaluatePayment(policy: Policy, challenge: PaymentChallenge, context: PolicyContext): PolicyDecision {
  const checks: PolicyCheck[] = [];
  const network = challenge.networkName;
  const asset = assetFromContract(network, challenge.assetContract);
  const code = asset.code;
  const decimals = asset.decimals;
  const amount = BigInt(challenge.amountAtomic || "0");
  const limit = policy.assetLimits[challenge.assetContract];
  const spent = BigInt(context.spentToday[challenge.assetContract] ?? "0");

  checks.push({
    id: "guard_enabled",
    label: "Spending guard is on",
    passed: policy.enabled,
    detail: policy.enabled ? "The guard is armed for this wallet." : "The guard is disabled — every payment is refused.",
  });

  checks.push({
    id: "rail_allowed",
    label: "Rail is allowed",
    passed: policy.rails.includes(challenge.rail),
    detail: policy.rails.includes(challenge.rail)
      ? `${challenge.rail.toUpperCase()} is enabled by this policy.`
      : `${challenge.rail.toUpperCase()} is not one of the enabled rails (${policy.rails.join(", ") || "none"}).`,
  });

  const merchant = policy.merchants.find(
    (entry) => normalizeHost(entry.host) === normalizeHost(challenge.merchantHost) && entry.payTo === challenge.payTo,
  );
  checks.push({
    id: "merchant_allowlisted",
    label: "Merchant is allowlisted",
    passed: Boolean(merchant),
    detail: merchant
      ? `${merchant.label} (${challenge.merchantHost} → ${shortAddress(challenge.payTo)}) is on the list.`
      : `No approved merchant matches host "${challenge.merchantHost || "unknown"}" and payee ${shortAddress(challenge.payTo)}.`,
  });

  checks.push({
    id: "asset_allowed",
    label: "Asset has a budget",
    passed: Boolean(limit),
    detail: limit
      ? `${code} is capped at ${formatFixed(limit.perPayment, decimals, 4, 2)} per payment.`
      : `${shortAddress(challenge.assetContract)} has no limit configured, so Orbit will not sign for it.`,
  });

  const perPaymentOk = Boolean(limit) && amount > 0n && amount <= BigInt(limit.perPayment || "0");
  checks.push({
    id: "per_payment_limit",
    label: "Under per-payment cap",
    passed: perPaymentOk,
    detail: limit
      ? amount <= BigInt(limit.perPayment || "0")
        ? `${formatFixed(challenge.amountAtomic, decimals, 4, 2)} ${code} ≤ ${formatFixed(limit.perPayment, decimals, 4, 2)} ${code}.`
        : `${formatFixed(challenge.amountAtomic, decimals, 4, 2)} ${code} exceeds the ${formatFixed(limit.perPayment, decimals, 4, 2)} ${code} per-payment cap.`
      : "No per-payment cap exists for this asset.",
  });

  const dailyLimit = BigInt(limit?.daily ?? "0");
  const dailyOk = Boolean(limit) && spent + amount <= dailyLimit;
  checks.push({
    id: "daily_limit",
    label: "Under daily budget",
    passed: dailyOk,
    detail: limit
      ? dailyOk
        ? `${formatFixed((spent + amount).toString(), decimals, 4, 2)} of ${formatFixed(limit.daily, decimals, 4, 2)} ${code} used today (UTC).`
        : `Today's ${formatFixed(spent.toString(), decimals, 4, 2)} ${code} plus ${formatFixed(challenge.amountAtomic, decimals, 4, 2)} ${code} would exceed the ${formatFixed(limit.daily, decimals, 4, 2)} ${code} daily budget.`
      : "No daily budget exists for this asset.",
  });

  if (context.expected) {
    const expected = context.expected;
    const railOk = challenge.rail === expected.rail;
    const assetOk = challenge.assetContract === expected.assetContract;
    const payeeOk = challenge.payTo === expected.payTo;
    const amountOk = compareAtomic(challenge.amountAtomic, expected.amountAtomic) <= 0;
    const passed = railOk && assetOk && payeeOk && amountOk;
    let detail: string;
    if (passed) detail = "The live 402 challenge matches the price, asset and payee published by Orbit.";
    else if (!railOk) detail = `Expected ${expected.rail.toUpperCase()} but the endpoint asked for ${challenge.rail.toUpperCase()}.`;
    else if (!assetOk) detail = "The live challenge asks for a different asset than the catalog price.";
    else if (!payeeOk) detail = "The live challenge pays a different address than the catalog merchant.";
    else detail = `The live challenge costs ${formatFixed(challenge.amountAtomic, decimals, 4, 2)} ${code}, more than the ${formatFixed(expected.amountAtomic, decimals, 4, 2)} ${code} catalog price.`;
    checks.push({ id: "challenge_integrity", label: "Price matches catalog", passed, detail });
  }

  const reasons = checks.filter((check) => !check.passed).map((check) => `${check.label}: ${check.detail}`);
  return { allowed: reasons.length === 0, checks, reasons };
}

export function remainingDaily(policy: Policy, assetContract: string, spent: string): string {
  const limit = policy.assetLimits[assetContract];
  if (!limit) return "0";
  return subtractAtomic(limit.daily, spent);
}

export function policySummary(policy: Policy, network: NetworkName): Array<{ assetCode: string; assetContract: string; decimals: number; perPayment: string; daily: string }> {
  return Object.entries(policy.assetLimits).map(([contract, limit]) => {
    const asset = findAsset(network, contract);
    return {
      assetCode: asset?.code ?? shortAddress(contract),
      assetContract: contract,
      decimals: asset?.decimals ?? 7,
      perPayment: limit.perPayment,
      daily: limit.daily,
    };
  });
}

export function shortAddress(value: string | undefined): string {
  if (!value) return "—";
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;
}
