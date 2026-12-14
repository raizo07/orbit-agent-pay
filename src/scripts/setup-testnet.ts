/**
 * One-command testnet bootstrap.
 *
 *   pnpm setup:testnet
 *
 * Generates three throwaway Stellar keypairs (agent, CLI agent, seller), funds
 * them with Friendbot, opens USDC trustlines, buys testnet USDC on the DEX for
 * the two payers, and writes `.env.local` plus the CLI's local policy.
 * Existing keys are reused unless --force is passed.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { defaultAssetLimits, makeDefaultPolicy, merchantForUrl } from "../core/policy";
import { atomicToDecimal } from "../core/units";

const HORIZON_URL = "https://horizon-testnet.stellar.org";
const FRIENDBOT_URL = "https://friendbot.stellar.org";
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const server = new Horizon.Server(HORIZON_URL);
const force = process.argv.includes("--force");
const root = process.cwd();
const envFile = path.join(root, ".env.local");
const orbitDir = path.join(root, ".orbit");

function log(message: string) {
  console.log(`  ${message}`);
}

function readExistingEnv(): Record<string, string> {
  if (!fs.existsSync(envFile)) return {};
  return dotenv.parse(fs.readFileSync(envFile, "utf8"));
}

function keypairFor(name: "AGENT_SECRET" | "CLI_AGENT_SECRET" | "SELLER_SECRET", existing: Record<string, string>): Keypair {
  const candidate = force ? undefined : existing[name];
  if (candidate) {
    try {
      return Keypair.fromSecret(candidate);
    } catch {
      // fall through and rotate an unreadable key
    }
  }
  return Keypair.random();
}

async function accountExists(publicKey: string): Promise<boolean> {
  try {
    await server.loadAccount(publicKey);
    return true;
  } catch {
    return false;
  }
}

async function ensureFunded(publicKey: string): Promise<void> {
  if (await accountExists(publicKey)) return;
  const response = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(publicKey)}`);
  if (!response.ok && response.status !== 400) {
    throw new Error(`Friendbot failed for ${publicKey}: HTTP ${response.status}`);
  }
  for (let attempt = 0; attempt < 10; attempt++) {
    if (await accountExists(publicKey)) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Account ${publicKey} did not appear on testnet after Friendbot.`);
}

async function submit(kp: Keypair, add: (builder: TransactionBuilder) => void): Promise<string> {
  const account = await server.loadAccount(kp.publicKey());
  const builder = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  add(builder);
  const tx = builder.setTimeout(90).build();
  tx.sign(kp);
  const result = await server.submitTransaction(tx);
  return result.hash;
}

async function ensureUsdcTrustline(kp: Keypair): Promise<void> {
  const account = await server.loadAccount(kp.publicKey());
  const exists = account.balances.some((balance: any) => balance.asset_code === "USDC" && balance.asset_issuer === USDC.issuer);
  if (exists) {
    log(`USDC trustline already open for ${short(kp.publicKey())}`);
    return;
  }
  const hash = await submit(kp, (builder) => {
    builder.addOperation(Operation.changeTrust({ asset: USDC }));
  });
  log(`USDC trustline opened for ${short(kp.publicKey())} · ${short(hash)}`);
}

async function usdcBalance(kp: Keypair): Promise<number> {
  const account = await server.loadAccount(kp.publicKey());
  const line = account.balances.find((balance: any) => balance.asset_code === "USDC");
  return line ? Number(line.balance) : 0;
}

async function ensureUsdcFloat(kp: Keypair, minimum = 20): Promise<void> {
  if ((await usdcBalance(kp)) >= minimum) {
    log(`${short(kp.publicKey())} already holds ≥ ${minimum} USDC`);
    return;
  }
  const quote = await bestSendQuote(Asset.native(), "100", USDC);
  if (!quote) {
    throw new Error("No testnet XLM→USDC path found. Try again shortly or use https://faucet.circle.com for USDC.");
  }
  const destination = quote.destination_amount;
  const min = (Number(destination) * 0.95).toFixed(7);
  const hash = await submit(kp, (builder) => {
    builder.addOperation(
      Operation.pathPaymentStrictSend({
        sendAsset: Asset.native(),
        sendAmount: "100",
        destination: kp.publicKey(),
        destAsset: USDC,
        destMin: min,
        path: quote.path.map((asset: any) => assetToSdk(asset)),
      }),
    );
  });
  log(`Bought ${atomicToDecimal(destination, 7).slice(0, 8)} USDC with 100 XLM for ${short(kp.publicKey())} · ${short(hash)}`);
}

async function bestSendQuote(source: Asset, amount: string, destination: Asset) {
  try {
    const paths = await server.strictSendPaths(source, amount, [destination]).call();
    return paths.records.find((record: any) => record.destination_asset_code === destination.code);
  } catch {
    return undefined;
  }
}

function assetToSdk(asset: any): Asset {
  return asset.asset_type === "native" ? Asset.native() : new Asset(asset.asset_code, asset.asset_issuer);
}

function short(value: string): string {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

async function main() {
  console.log("\n  ORBIT · testnet bootstrap\n");
  const existing = readExistingEnv();
  const agent = keypairFor("AGENT_SECRET", existing);
  const cliAgent = keypairFor("CLI_AGENT_SECRET", existing);
  const seller = keypairFor("SELLER_SECRET", existing);
  const publicUrl = existing.ORBIT_PUBLIC_URL || "http://localhost:8787";

  for (const kp of [agent, seller, cliAgent]) {
    await ensureFunded(kp.publicKey());
    log(`Funded ${short(kp.publicKey())} with testnet XLM`);
  }

  for (const kp of [agent, seller, cliAgent]) {
    await ensureUsdcTrustline(kp);
  }

  await ensureUsdcFloat(agent);
  await ensureUsdcFloat(cliAgent);

  const env = {
    ...existing,
    PORT: existing.PORT || "8787",
    STELLAR_NETWORK: "testnet",
    STELLAR_RPC_URL: "https://soroban-testnet.stellar.org",
    STELLAR_HORIZON_URL: HORIZON_URL,
    ORBIT_PUBLIC_URL: publicUrl,
    AGENT_SECRET: agent.secret(),
    CLI_AGENT_SECRET: cliAgent.secret(),
    SELLER_SECRET: seller.secret(),
    PAY_TO: seller.publicKey(),
    X402_FACILITATOR_URL: existing.X402_FACILITATOR_URL || "https://www.x402.org/facilitator",
    MPP_SECRET_KEY: existing.MPP_SECRET_KEY || crypto.randomBytes(32).toString("hex"),
  };

  const lines = [
    "# Generated by `pnpm setup:testnet`. Testnet-only keys — never reuse on mainnet.",
    ...Object.entries(env).map(([key, value]) => `${key}=${value}`),
    "",
  ];
  fs.writeFileSync(envFile, lines.join("\n"), { mode: 0o600 });

  fs.mkdirSync(orbitDir, { recursive: true });
  const policyFile = path.join(orbitDir, "policy.json");
  if (!fs.existsSync(policyFile) || force) {
    const merchant = merchantForUrl(publicUrl, seller.publicKey(), "Orbit testnet endpoints");
    const policy = makeDefaultPolicy([merchant], defaultAssetLimits("testnet"));
    fs.writeFileSync(policyFile, JSON.stringify(policy, null, 2) + "\n");
  }
  const ledgerFile = path.join(orbitDir, "ledger.json");
  if (!fs.existsSync(ledgerFile) || force) {
    fs.writeFileSync(ledgerFile, JSON.stringify({ version: 1, payments: [] }, null, 2) + "\n");
  }

  // If a console store already exists, keep it pointing at the current seller
  // and public host without touching the operator's custom budgets.
  const storeFile = path.join(root, "data", "orbit.json");
  if (fs.existsSync(storeFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(storeFile, "utf8"));
      if (data?.policy) {
        const host = new URL(publicUrl).hostname.toLowerCase();
        const existingMerchant = data.policy.merchants?.find((item: any) => item.id === "mer_orbit") ?? data.policy.merchants?.[0];
        if (existingMerchant) {
          existingMerchant.host = host;
          existingMerchant.payTo = seller.publicKey();
          existingMerchant.label = "Orbit testnet endpoints";
        } else {
          data.policy.merchants = [
            { id: "mer_orbit", label: "Orbit testnet endpoints", host, payTo: seller.publicKey(), createdAt: new Date().toISOString() },
          ];
        }
        data.policy.updatedAt = new Date().toISOString();
        fs.writeFileSync(storeFile, JSON.stringify(data, null, 2) + "\n");
        log("Updated the existing console policy with the current seller address");
      }
    } catch {
      log("Could not update data/orbit.json automatically — use Restore defaults in the console if needed");
    }
  }

  console.log("\n  Setup complete.\n");
  console.log(`  Agent wallet   ${agent.publicKey()}`);
  console.log(`  CLI wallet     ${cliAgent.publicKey()}`);
  console.log(`  Seller payTo   ${seller.publicKey()}`);
  console.log(`  Public URL     ${publicUrl}`);
  console.log(`  Env file       ${path.relative(root, envFile)} (gitignored)`);
  console.log(`  CLI policy     ${path.relative(root, policyFile)}`);
  console.log("\n  Next: pnpm dev   →  open http://localhost:5173\n");
  console.log("  Or pay an endpoint from the CLI: pnpm orbit pay http://localhost:8787/api/paid/signal\n");
}

main().catch((error) => {
  console.error("\n  Setup failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
