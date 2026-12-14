import fs from "node:fs";
import path from "node:path";
import { Keypair, Networks } from "@stellar/stellar-sdk";
import dotenv from "dotenv";
import type { NetworkId, NetworkName, SetupState } from "./types.js";
import { NETWORK_IDS } from "./assets.js";

let envLoaded = false;

/** Load .env.local first, then .env. Existing process env always wins. */
export function loadEnv(cwd = process.cwd()): void {
  if (envLoaded) return;
  envLoaded = true;
  const local = path.join(cwd, ".env.local");
  const base = path.join(cwd, ".env");
  if (fs.existsSync(local)) dotenv.config({ path: local, override: false });
  if (fs.existsSync(base)) dotenv.config({ path: base, override: false });
}

export type AppConfig = {
  port: number;
  network: NetworkName;
  networkId: NetworkId;
  networkPassphrase: string;
  rpcUrl: string;
  horizonUrl: string;
  publicUrl: string;
  agentSecret?: string;
  cliAgentSecret?: string;
  sellerSecret?: string;
  payTo?: string;
  mppSecretKey: string;
  x402FacilitatorUrl: string;
  x402FacilitatorApiKey?: string;
  dataDir: string;
  orbitDir: string;
  agentKeypair?: Keypair;
  agentAddress?: string;
  sellerKeypair?: Keypair;
};

export function getConfig(): AppConfig {
  loadEnv();
  const network: NetworkName = process.env.STELLAR_NETWORK === "pubnet" ? "pubnet" : "testnet";
  const networkId = NETWORK_IDS[network];
  const networkPassphrase = network === "pubnet" ? Networks.PUBLIC : Networks.TESTNET;
  const port = Number(process.env.PORT || "8787");
  const vercelHost =
    process.env.VERCEL_ENV === "production"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      : process.env.VERCEL_URL;
  const publicUrl = (process.env.ORBIT_PUBLIC_URL || (vercelHost ? withHttps(vercelHost) : `http://localhost:${port}`)).replace(/\/$/, "");
  const agentSecret = clean(process.env.AGENT_SECRET);
  const cliAgentSecret = clean(process.env.CLI_AGENT_SECRET);
  const sellerSecret = clean(process.env.SELLER_SECRET);
  const agentKeypair = safeKeypair(agentSecret);
  const sellerKeypair = safeKeypair(sellerSecret);
  return {
    port,
    network,
    networkId,
    networkPassphrase,
    rpcUrl:
      clean(process.env.STELLAR_RPC_URL) ||
      (network === "pubnet" ? "https://soroban-rpc.mainnet.stellar.gateway.fm" : "https://soroban-testnet.stellar.org"),
    horizonUrl: clean(process.env.STELLAR_HORIZON_URL) || (network === "pubnet" ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org"),
    publicUrl,
    agentSecret,
    cliAgentSecret,
    sellerSecret,
    payTo: clean(process.env.PAY_TO) || sellerKeypair?.publicKey(),
    mppSecretKey: clean(process.env.MPP_SECRET_KEY) || "orbit-local-dev-secret-change-me",
    x402FacilitatorUrl:
      clean(process.env.X402_FACILITATOR_URL) ||
      (network === "pubnet" ? "https://channels.openzeppelin.com/x402" : "https://www.x402.org/facilitator"),
    x402FacilitatorApiKey: clean(process.env.X402_FACILITATOR_API_KEY),
    dataDir: path.resolve(process.env.ORBIT_DATA_DIR || path.join(process.cwd(), "data")),
    orbitDir: path.resolve(process.env.ORBIT_DIR || path.join(process.cwd(), ".orbit")),
    agentKeypair,
    agentAddress: agentKeypair?.publicKey(),
    sellerKeypair,
  };
}

export function requireAgentKeypair(config = getConfig()): Keypair {
  if (!config.agentKeypair) {
    throw new SetupRequiredError();
  }
  return config.agentKeypair;
}

export class SetupRequiredError extends Error {
  constructor() {
    super("No agent key configured. Run `pnpm setup:testnet` first.");
    this.name = "SetupRequiredError";
  }
}

export function getSetupState(config = getConfig()): SetupState {
  return {
    hasAgentKey: Boolean(config.agentKeypair),
    hasSeller: Boolean(config.payTo),
    payTo: config.payTo,
    agentAddress: config.agentAddress,
    facilitatorUrl: config.x402FacilitatorUrl,
    networkId: config.networkId,
    horizonUrl: config.horizonUrl,
    rpcUrl: config.rpcUrl,
    publicUrl: config.publicUrl,
  };
}

function withHttps(value: string): string {
  return value.startsWith("http://") || value.startsWith("https://") ? value : `https://${value}`;
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function safeKeypair(secret: string | undefined): Keypair | undefined {
  if (!secret) return undefined;
  try {
    return Keypair.fromSecret(secret);
  } catch {
    return undefined;
  }
}
