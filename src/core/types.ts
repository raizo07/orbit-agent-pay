/** Shared types for the Orbit checkout engine, API and CLI. */

export type Rail = "x402" | "mpp";
export type NetworkName = "testnet" | "pubnet";
export type NetworkId = "stellar:testnet" | "stellar:pubnet";

export type AssetInfo = {
  code: string;
  name: string;
  /** SEP-41 contract (Stellar Asset Contract for classic assets). */
  contract: string;
  issuer?: string;
  decimals: number;
  network: NetworkName;
  /** A short brand-neutral colour used by charts and asset chips. */
  tone: string;
};

export type Merchant = {
  id: string;
  label: string;
  host: string;
  payTo: string;
  createdAt: string;
};

export type AssetLimit = {
  /** Atomic units, decimal string. */
  perPayment: string;
  /** Atomic units, decimal string. Rolling UTC day. */
  daily: string;
};

export type Policy = {
  version: 1;
  enabled: boolean;
  rails: Rail[];
  /** Keyed by SEP-41 contract id so an asset code can never be spoofed. */
  assetLimits: Record<string, AssetLimit>;
  merchants: Merchant[];
  updatedAt: string;
};

export type PaymentChallenge = {
  rail: Rail;
  resourceUrl: string;
  scheme: string;
  network: string;
  networkName: NetworkName;
  networkId: NetworkId;
  assetContract: string;
  assetCode: string;
  assetDecimals: number;
  amountAtomic: string;
  payTo: string;
  merchantHost: string;
  merchantLabel?: string;
  description?: string;
  maxTimeoutSeconds?: number;
  challengeId?: string;
  /** Original decoded payloads, useful for debugging and the receipt UI. */
  raw: unknown;
};

export type PolicyCheck = {
  id:
    | "guard_enabled"
    | "rail_allowed"
    | "merchant_allowlisted"
    | "asset_allowed"
    | "per_payment_limit"
    | "daily_limit"
    | "challenge_integrity";
  label: string;
  passed: boolean;
  detail: string;
};

export type PolicyDecision = {
  allowed: boolean;
  checks: PolicyCheck[];
  reasons: string[];
};

export type PaymentReceipt = {
  rail: Rail;
  transactionHash?: string;
  reference?: string;
  payer?: string;
  network?: string;
  raw?: unknown;
};

export type EngineStep = {
  id: string;
  label: string;
  status: "ok" | "blocked" | "error" | "info";
  detail: string;
  at: string;
  durationMs?: number;
};

export type PaymentStatus = "settled" | "blocked" | "failed";

export type PaymentRecord = {
  id: string;
  createdAt: string;
  status: PaymentStatus;
  rail?: Rail;
  source: "console" | "cli" | "seed";
  endpointId?: string;
  endpointTitle?: string;
  resourceUrl: string;
  merchantLabel?: string;
  merchantHost?: string;
  payTo?: string;
  assetCode?: string;
  assetContract?: string;
  assetDecimals?: number;
  amountAtomic?: string;
  transactionHash?: string;
  receiptReference?: string;
  payer?: string;
  latencyMs?: number;
  reasons?: string[];
  checks?: PolicyCheck[];
  dataPreview?: unknown;
  error?: string;
};

export type EndpointCatalogItem = {
  id: string;
  title: string;
  tagline: string;
  description: string;
  path: string;
  method: "GET";
  rail: Rail;
  priceAtomic: string;
  assetCode: string;
  icon: "activity" | "route" | "sparkles" | "shield";
  accent: "lime" | "blue" | "amber" | "violet";
  sample: string;
  /** A tiny hint shown in the UI before purchase. */
  outputHint: string;
};

export type AgentBalances = {
  address: string;
  xlm?: string;
  assets: Record<string, string>;
  fetchedAt: string;
  error?: string;
};

export type SetupState = {
  hasAgentKey: boolean;
  hasSeller: boolean;
  payTo?: string;
  agentAddress?: string;
  facilitatorUrl: string;
  networkId: NetworkId;
  horizonUrl: string;
  rpcUrl: string;
  publicUrl: string;
};

export type PaymentStats = {
  totalSettledAtomic: string;
  settledCount: number;
  blockedCount: number;
  failedCount: number;
  totalAttempts: number;
  successRate: number | null;
  avgLatencyMs: number | null;
  byRail: {
    x402: { count: number; atomic: string };
    mpp: { count: number; atomic: string };
  };
  spentToday: Record<string, string>;
  lastPaymentAt: string | null;
};

export type ConsoleEndpoint = EndpointCatalogItem & { url: string };

export type ConsoleState = {
  setup: SetupState & { ready: boolean };
  agent: {
    address?: string;
    balances: AgentBalances | null;
  };
  policy: Policy;
  assets: AssetInfo[];
  endpoints: ConsoleEndpoint[];
  payments: PaymentRecord[];
  stats: PaymentStats;
  serverTime: string;
  networkId: NetworkId;
};
