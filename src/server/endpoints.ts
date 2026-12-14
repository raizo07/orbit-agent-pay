import { Asset, Horizon } from "@stellar/stellar-sdk";
import type { AppConfig } from "../core/config.js";
import { findAssetByCode } from "../core/assets.js";
import type { EndpointCatalogItem } from "../core/types.js";
import { decimalToAtomic, formatAtomic } from "../core/units.js";

export const CATALOG: EndpointCatalogItem[] = [
  {
    id: "market-pulse",
    title: "DEX Pulse",
    tagline: "See where XLM/USDC is actually executable.",
    description:
      "Live testnet path-payment quotes at two sizes, the execution gap between them, and current network fee pressure. Built for agents that need a sanity check before a trade.",
    path: "/api/paid/market-pulse",
    method: "GET",
    rail: "x402",
    priceAtomic: "200000",
    assetCode: "USDC",
    icon: "activity",
    accent: "lime",
    sample: "GET /api/paid/market-pulse",
    outputHint: "quotes · execution gap · fee stats · latest ledger",
  },
  {
    id: "route-quote",
    title: "Route Quote",
    tagline: "A precise XLM → USDC quote on demand.",
    description:
      "Ask for any size from 1 to 10,000 XLM and receive the best testnet path, destination amount and a 50 bps min-receive floor. Settled per call with MPP charge — no facilitator in the middle.",
    path: "/api/paid/route-quote",
    method: "GET",
    rail: "mpp",
    priceAtomic: "100000",
    assetCode: "USDC",
    icon: "route",
    accent: "blue",
    sample: "GET /api/paid/route-quote?amount=250",
    outputHint: "best path · receive amount · min-receive floor",
  },
  {
    id: "treasury-brief",
    title: "Treasury Brief",
    tagline: "The numbers a treasurer checks before coffee.",
    description:
      "A compact morning brief for the agent's treasury: live XLM and USDC float, fees, the XLM→USDC executable rate and the latest ledger. A deliberately premium call — above the default per-payment cap, so the firewall will ask for a policy change first.",
    path: "/api/paid/treasury-brief",
    method: "GET",
    rail: "x402",
    priceAtomic: "1000000",
    assetCode: "USDC",
    icon: "sparkles",
    accent: "amber",
    sample: "GET /api/paid/treasury-brief",
    outputHint: "float · executable rate · fee pressure · calls to action",
  },
];

export function endpointById(id: string): EndpointCatalogItem | undefined {
  return CATALOG.find((item) => item.id === id);
}

export function endpointUrl(config: AppConfig, item: EndpointCatalogItem): string {
  return `${config.publicUrl}${item.path}`;
}

export function expectedFor(config: AppConfig, item: EndpointCatalogItem) {
  const asset = findAssetByCode(config.network, item.assetCode);
  if (!asset) throw new Error(`Catalog asset ${item.assetCode} is not registered on ${config.network}`);
  if (!config.payTo) throw new Error("PAY_TO is not configured");
  return {
    rail: item.rail,
    assetContract: asset.contract,
    amountAtomic: item.priceAtomic,
    payTo: config.payTo,
  };
}

function horizon(config: AppConfig): Horizon.Server {
  return new Horizon.Server(config.horizonUrl);
}

function usdcAsset(config: AppConfig): Asset {
  const asset = findAssetByCode(config.network, "USDC");
  if (!asset?.issuer) throw new Error("USDC issuer unavailable");
  return new Asset(asset.code, asset.issuer);
}

function codeOf(asset: any): string {
  return asset.asset_type === "native" ? "XLM" : asset.asset_code;
}

async function quoteXlmToUsdc(config: AppConfig, amountXlm: string) {
  const server = horizon(config);
  const paths = await server.strictSendPaths(Asset.native(), amountXlm, [usdcAsset(config)]).call();
  const quote = paths.records.find((record: any) => record.destination_asset_code === "USDC");
  if (!quote) {
    return { sizeXlm: amountXlm, receiveUsdc: "0", path: [] as string[] };
  }
  return {
    sizeXlm: amountXlm,
    receiveUsdc: quote.destination_amount as string,
    path: quote.path.map(codeOf) as string[],
  };
}

function perUnit(receive: string, size: string): number {
  return Number(receive) / Number(size);
}

export type MarketPulse = {
  product: "Orbit DEX Pulse";
  pair: "XLM/USDC";
  network: string;
  asOf: string;
  quotes: Array<{ sizeXlm: string; receiveUsdc: string; path: string[]; usdcPerXlm: string }>;
  executionGapBps: number;
  fees: { median: string; p90: string; mode: string };
  latestLedger: number;
  source: string;
  disclaimer: string;
};

export async function marketPulse(config: AppConfig, _query: any = {}): Promise<MarketPulse> {
  const server = horizon(config);
  const [small, large, fees, ledgers] = await Promise.all([
    quoteXlmToUsdc(config, "100"),
    quoteXlmToUsdc(config, "1000"),
    server.feeStats().catch(() => undefined),
    server.ledgers().order("desc").limit(1).call().catch(() => undefined),
  ]);

  const smallUnit = perUnit(small.receiveUsdc, small.sizeXlm);
  const largeUnit = perUnit(large.receiveUsdc, large.sizeXlm);
  const executionGapBps = smallUnit > 0 ? Number((((smallUnit - largeUnit) / smallUnit) * 10000).toFixed(2)) : 0;
  const feeCharged: any = (fees as any)?.fee_charged ?? {};
  const latestLedger =
    (ledgers as any)?.records?.[0]?.sequence ?? Number((fees as any)?.last_ledger ?? 0);

  return {
    product: "Orbit DEX Pulse",
    pair: "XLM/USDC",
    network: config.network === "pubnet" ? "Stellar Mainnet" : "Stellar Testnet",
    asOf: new Date().toISOString(),
    quotes: [
      { ...small, usdcPerXlm: smallUnit.toFixed(7) },
      { ...large, usdcPerXlm: largeUnit.toFixed(7) },
    ],
    executionGapBps,
    fees: {
      median: String(feeCharged.median ?? feeCharged.p50 ?? "—"),
      p90: String(feeCharged.p90 ?? "—"),
      mode: String(feeCharged.mode ?? "—"),
    },
    latestLedger,
    source: "Horizon strict-send path finding and fee stats",
    disclaimer: "Indicative testnet liquidity. Not investment advice and not an order.",
  };
}

export type RouteQuote = {
  product: "Orbit Route Quote";
  route: "XLM → USDC";
  network: string;
  asOf: string;
  sendAmountXlm: string;
  receiveAmountUsdc: string;
  path: string[];
  slippageBps: number;
  minReceiveUsdc: string;
  estimatedXlmPerUsdc: string;
  source: string;
};

export async function routeQuote(config: AppConfig, query: any = {}): Promise<RouteQuote> {
  const requested = Number(query?.amount ?? 100);
  const safeAmount = Number.isFinite(requested) ? Math.min(10000, Math.max(1, requested)) : 100;
  const sendAmount = safeAmount.toFixed(7);
  const quote = await quoteXlmToUsdc(config, sendAmount);
  const receive = Number(quote.receiveUsdc);
  const minReceive = (receive * 0.995).toFixed(7);
  const unit = perUnit(quote.receiveUsdc, sendAmount);
  return {
    product: "Orbit Route Quote",
    route: "XLM → USDC",
    network: config.network === "pubnet" ? "Stellar Mainnet" : "Stellar Testnet",
    asOf: new Date().toISOString(),
    sendAmountXlm: sendAmount,
    receiveAmountUsdc: quote.receiveUsdc,
    path: quote.path,
    slippageBps: 50,
    minReceiveUsdc: minReceive,
    estimatedXlmPerUsdc: unit > 0 ? (1 / unit).toFixed(7) : "0",
    source: "Horizon strict-send path finding",
  };
}

export function priceAtomicFor(price: number, decimals = 7): string {
  return decimalToAtomic(price.toFixed(decimals), decimals);
}

export type TreasuryBrief = {
  product: "Orbit Treasury Brief";
  network: string;
  asOf: string;
  agent: { address?: string; xlm: string; usdc: string };
  merchant: { address?: string; xlm: string; usdc: string };
  market: { executableXlmToUsdc: string; feeP50: string; latestLedger: number };
  attention: string[];
  source: string;
};

async function accountSnapshot(config: AppConfig, address: string | undefined) {
  if (!address) return { address, xlm: "0", usdc: "0" };
  try {
    const server = horizon(config);
    const account = await server.loadAccount(address);
    const native = account.balances.find((balance: any) => balance.asset_type === "native");
    const stable = account.balances.find((balance: any) => balance.asset_code === "USDC");
    const xlm = native ? (native as any).balance : "0";
    const usdc = stable ? (stable as any).balance : "0";
    return { address, xlm, usdc };
  } catch {
    return { address, xlm: "0", usdc: "0" };
  }
}

export async function treasuryBrief(config: AppConfig, _query: any = {}): Promise<TreasuryBrief> {
  const [pulse, agent, merchant] = await Promise.all([
    marketPulse(config),
    accountSnapshot(config, config.agentAddress),
    accountSnapshot(config, config.payTo),
  ]);
  const attention: string[] = [];
  const xlmRate = pulse.quotes[0]?.receiveUsdc ?? "0";
  attention.push(`100 XLM currently routes to ${formatAtomic(xlmRate, 7, 4)} USDC on testnet.`);
  attention.push(`Agent float: ${formatAtomic(agent.xlm, 7, 2)} XLM and ${formatAtomic(agent.usdc, 7, 4)} USDC.`);
  const feeP50 = pulse.fees.median;
  if (feeP50 !== "—" && Number(feeP50) > 10000) attention.push(`Fee pressure is elevated at ${feeP50} stroops p50 — batch non-urgent calls.`);
  else attention.push(`Fee pressure is calm at ${feeP50} stroops p50.`);
  if (pulse.executionGapBps > 10) attention.push(`The 100 vs 1,000 XLM execution gap is ${pulse.executionGapBps} bps — split large routes.`);
  else attention.push(`Execution gap between 100 and 1,000 XLM is ${pulse.executionGapBps} bps.`);
  return {
    product: "Orbit Treasury Brief",
    network: pulse.network,
    asOf: new Date().toISOString(),
    agent,
    merchant,
    market: { executableXlmToUsdc: xlmRate, feeP50, latestLedger: pulse.latestLedger },
    attention,
    source: "Horizon accounts, path finding and fee stats",
  };
}
