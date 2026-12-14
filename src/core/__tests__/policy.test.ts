import { describe, expect, it } from "vitest";
import { defaultAssetLimits, evaluatePayment, makeDefaultPolicy, spentTodayByAsset } from "../policy";
import type { PaymentChallenge, PaymentRecord, Policy } from "../types";

const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const SELLER = "GCN6WOCKNOEQATIGGHMANK5BNZ2UBNHUAOA7C32RILDI2QC5XOX7I2M3";
const AGENT = "GBDCBVIOU4UT7LFHVBJO3GT7QWVDDXNQDEZSSLKYXJNKP7WBBUHGNDHP";

const policy: Policy = makeDefaultPolicy(
  [{ id: "mer_orbit", label: "Orbit testnet endpoints", host: "localhost", payTo: SELLER, createdAt: new Date().toISOString() }],
  defaultAssetLimits("testnet"),
);

function challenge(overrides: Partial<PaymentChallenge> = {}): PaymentChallenge {
  return {
    rail: "x402",
    resourceUrl: "http://localhost:8787/api/paid/market-pulse",
    scheme: "exact",
    network: "stellar:testnet",
    networkName: "testnet",
    networkId: "stellar:testnet",
    assetContract: USDC,
    assetCode: "USDC",
    assetDecimals: 7,
    amountAtomic: "200000", // 0.02 USDC
    payTo: SELLER,
    merchantHost: "localhost",
    raw: {},
    ...overrides,
  };
}

function check(policyToUse: Policy, overrides: Partial<PaymentChallenge> = {}, context: Parameters<typeof evaluatePayment>[2] = { spentToday: {} }) {
  const decision = evaluatePayment(policyToUse, challenge(overrides), context);
  return { decision, failed: decision.checks.filter((entry) => !entry.passed).map((entry) => entry.id) };
}

describe("evaluatePayment — the pre-signature firewall", () => {
  it("allows a challenge that passes every rule", () => {
    const { decision, failed } = check(policy);
    expect(decision.allowed).toBe(true);
    expect(failed).toEqual([]);
    expect(decision.checks.map((entry) => entry.id)).toEqual([
      "guard_enabled",
      "rail_allowed",
      "merchant_allowlisted",
      "asset_allowed",
      "per_payment_limit",
      "daily_limit",
    ]);
  });

  it("refuses a merchant whose host is not allowlisted", () => {
    const { decision, failed } = check(policy, { merchantHost: "evil.example" });
    expect(decision.allowed).toBe(false);
    expect(failed).toContain("merchant_allowlisted");
  });

  it("matches host and payee together, not just the host", () => {
    const { decision, failed } = check(policy, { payTo: AGENT });
    expect(decision.allowed).toBe(false);
    expect(failed).toContain("merchant_allowlisted");
  });

  it("refuses a premium call above the per-payment cap", () => {
    const { decision, failed } = check(policy, { amountAtomic: "1000000" }); // 0.10 USDC
    expect(decision.allowed).toBe(false);
    expect(failed).toContain("per_payment_limit");
    // The daily budget still has room, but one failing check is enough.
    expect(failed).not.toContain("daily_limit");
  });

  it("refuses a call that would exceed today's remaining budget", () => {
    const { decision, failed } = check(policy, {}, { spentToday: { [USDC]: "9900000" } }); // 0.99 already spent
    expect(decision.allowed).toBe(false);
    expect(failed).toContain("daily_limit");
  });

  it("allows a call that lands exactly on the daily limit", () => {
    const { decision } = check(policy, { amountAtomic: "100000" }, { spentToday: { [USDC]: "9900000" } });
    expect(decision.allowed).toBe(true);
  });

  it("refuses a rail that has been disabled", () => {
    const { decision, failed } = check({ ...policy, rails: ["mpp"] });
    expect(decision.allowed).toBe(false);
    expect(failed).toContain("rail_allowed");
  });

  it("refuses everything when the guard is off", () => {
    const { decision, failed } = check({ ...policy, enabled: false });
    expect(decision.allowed).toBe(false);
    expect(failed).toContain("guard_enabled");
  });

  it("refuses an asset with no configured budget", () => {
    const { decision, failed } = check(
      { ...policy, assetLimits: {} },
      { assetContract: "CCUUDM434BMZMYWYDITHFXHDMIVTGGD6T2I5UKNX5BSLXLW7HVR4MCGZ" },
    );
    expect(decision.allowed).toBe(false);
    expect(failed).toEqual(expect.arrayContaining(["asset_allowed", "per_payment_limit", "daily_limit"]));
  });

  it("checks the live challenge against catalog terms", () => {
    const expected = { rail: "x402" as const, assetContract: USDC, amountAtomic: "200000", payTo: SELLER };
    expect(check(policy, {}, { spentToday: {}, expected }).decision.allowed).toBe(true);
    const priceChanged = check(policy, { amountAtomic: "300000" }, { spentToday: {}, expected });
    expect(priceChanged.decision.allowed).toBe(false);
    expect(priceChanged.failed).toContain("challenge_integrity");
    const railChanged = check(policy, { rail: "mpp" }, { spentToday: {}, expected });
    expect(railChanged.failed).toContain("challenge_integrity");
  });

  it("does not let a lookalike asset inherit the USDC budget", () => {
    const { decision, failed } = check(policy, { assetContract: AGENT, amountAtomic: "100000" });
    expect(decision.allowed).toBe(false);
    expect(failed).toEqual(expect.arrayContaining(["asset_allowed", "per_payment_limit", "daily_limit"]));
  });
});

describe("spentTodayByAsset", () => {
  const base = {
    id: "1",
    source: "console" as const,
    resourceUrl: "http://localhost:8787/x",
    assetContract: USDC,
    assetDecimals: 7,
  };
  const payments: PaymentRecord[] = [
    { ...base, id: "settled-today", createdAt: "2026-12-14T10:00:00.000Z", status: "settled", amountAtomic: "200000" },
    { ...base, id: "settled-today-2", createdAt: "2026-12-14T23:59:00.000Z", status: "settled", amountAtomic: "100000" },
    { ...base, id: "blocked-today", createdAt: "2026-12-14T12:00:00.000Z", status: "blocked", amountAtomic: "1000000" },
    { ...base, id: "failed-today", createdAt: "2026-12-14T12:00:00.000Z", status: "failed", amountAtomic: "1000000" },
    { ...base, id: "settled-yesterday", createdAt: "2026-12-13T23:59:59.000Z", status: "settled", amountAtomic: "500000" },
  ];

  it("counts only settled payments from the same UTC day", () => {
    const totals = spentTodayByAsset(payments, new Date("2026-12-14T13:00:00.000Z"));
    expect(totals[USDC]).toBe("300000");
  });

  it("starts from zero after the UTC midnight boundary", () => {
    const totals = spentTodayByAsset(payments, new Date("2026-12-15T00:00:00.000Z"));
    expect(totals[USDC]).toBeUndefined();
  });
});
