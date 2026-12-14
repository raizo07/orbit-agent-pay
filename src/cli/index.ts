#!/usr/bin/env node
/**
 * orbit — one checkout for x402 and MPP, with a spending firewall.
 *
 * Also installable as the `stellar-orbit` plugin so it can be invoked as
 * `stellar orbit ...`.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Horizon, Keypair, StrKey } from "@stellar/stellar-sdk";
import { getConfig, loadEnv, type AppConfig } from "../core/config";
import { findAssetByCode, assetsFor } from "../core/assets";
import { decimalToAtomic, formatFixed } from "../core/units";
import {
  defaultAssetLimits,
  hostOfUrl,
  makeDefaultPolicy,
  merchantForUrl,
  spentTodayByAsset,
} from "../core/policy";
import { payWithPolicy } from "../core/payments";
import type { PaymentRecord, Policy } from "../core/types";

const VERSION = "1.0.0";
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = {
  reset: color ? "\x1b[0m" : "",
  dim: color ? "\x1b[2m" : "",
  bold: color ? "\x1b[1m" : "",
  lime: color ? "\x1b[38;5;154m" : "",
  cyan: color ? "\x1b[36m" : "",
  amber: color ? "\x1b[33m" : "",
  red: color ? "\x1b[31m" : "",
  cream: color ? "\x1b[38;5;230m" : "",
};

function out(text = ""): void {
  process.stdout.write(`${text}\n`);
}
function err(text: string): void {
  process.stderr.write(`${text}\n`);
}
function short(value: string | undefined, head = 6, tail = 4): string {
  if (!value) return "—";
  return value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;
}
function banner(): void {
  out(`${c.lime}◉${c.reset} ${c.bold}ORBIT${c.reset} ${c.dim}/${c.reset} checkout with a spending firewall`);
  out();
}

// ---------------------------------------------------------------------------
// Local policy + ledger
// ---------------------------------------------------------------------------
type LocalLedger = { version: 1; payments: PaymentRecord[] };

function policyPath(config: AppConfig): string {
  return path.join(config.orbitDir, "policy.json");
}
function ledgerPath(config: AppConfig): string {
  return path.join(config.orbitDir, "ledger.json");
}

function readPolicy(config: AppConfig): Policy {
  const file = policyPath(config);
  if (!fs.existsSync(file)) {
    throw new Error(`No CLI policy at ${path.relative(process.cwd(), file)}. Run \`orbit init\` first.`);
  }
  const policy = JSON.parse(fs.readFileSync(file, "utf8")) as Policy;
  if (!policy || policy.version !== 1 || !policy.assetLimits || !Array.isArray(policy.merchants)) {
    throw new Error(`Policy file ${file} is not a valid Orbit policy.`);
  }
  return policy;
}

function writePolicy(config: AppConfig, policy: Policy): void {
  fs.mkdirSync(config.orbitDir, { recursive: true });
  fs.writeFileSync(policyPath(config), JSON.stringify({ ...policy, updatedAt: new Date().toISOString() }, null, 2) + "\n");
}

function readLedger(config: AppConfig): LocalLedger {
  const file = ledgerPath(config);
  if (!fs.existsSync(file)) return { version: 1, payments: [] };
  return JSON.parse(fs.readFileSync(file, "utf8")) as LocalLedger;
}

function writeLedger(config: AppConfig, ledger: LocalLedger): void {
  fs.mkdirSync(config.orbitDir, { recursive: true });
  const file = ledgerPath(config);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

function cliKeypair(config: AppConfig): Keypair {
  const secret = process.env.ORBIT_SECRET || config.cliAgentSecret || config.agentSecret;
  if (!secret) {
    throw new Error("No signing key found. Run `pnpm setup:testnet`, or set ORBIT_SECRET / CLI_AGENT_SECRET.");
  }
  try {
    return Keypair.fromSecret(secret);
  } catch {
    throw new Error("ORBIT_SECRET / CLI_AGENT_SECRET is not a valid Stellar secret key.");
  }
}

/** Atomic mkdir lock so two CLI processes cannot both spend the same daily budget. */
async function acquireLock(config: AppConfig, timeoutMs = 45_000): Promise<() => void> {
  fs.mkdirSync(config.orbitDir, { recursive: true });
  const lockDir = path.join(config.orbitDir, "ledger.lock");
  const started = Date.now();
  while (true) {
    try {
      fs.mkdirSync(lockDir);
      fs.writeFileSync(path.join(lockDir, "owner"), String(process.pid));
      return () => fs.rmSync(lockDir, { recursive: true, force: true });
    } catch (error: any) {
      if (error?.code !== "EEXIST") throw error;
      try {
        const stat = fs.statSync(lockDir);
        if (Date.now() - stat.mtimeMs > 120_000) {
          fs.rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - started > timeoutMs) throw new Error("Timed out waiting for another Orbit process to release the ledger lock.");
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

// ---------------------------------------------------------------------------
// Argument parsing
// ---------------------------------------------------------------------------
type Parsed = { positionals: string[]; flags: Record<string, string | boolean> };

function parseArgs(argv: string[]): Parsed {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const [name, inline] = arg.slice(2).split("=");
      if (inline !== undefined) {
        flags[name] = inline;
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("-")) {
          flags[name] = next;
          i++;
        } else {
          flags[name] = true;
        }
      }
    } else if (arg === "-h") {
      flags.help = true;
    } else if (arg === "-v") {
      flags.version = true;
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function help(): void {
  banner();
  out(`${c.bold}USAGE${c.reset}`);
  out("  orbit pay <url> [--data '<json>'] [--json] [--verbose]");
  out("  orbit policy [show|path]");
  out("  orbit allow <url> --pay-to <G…|C…> [--label <name>]");
  out("  orbit limit --asset USDC --per-payment <amount> --daily <amount>");
  out("  orbit rails --enable x402,mpp   (or --disable x402)");
  out("  orbit guard on|off");
  out("  orbit balances");
  out("  orbit init [--force]");
  out("  orbit help");
  out();
  out(`${c.bold}WHAT IT DOES${c.reset}`);
  out("  Sends one HTTP request. If the endpoint answers 402, Orbit decodes the");
  out("  x402 or MPP challenge, checks your local policy *before signing*, pays,");
  out("  and prints the receipt. No policy file, no signature.");
  out();
  out(`${c.bold}EXAMPLES${c.reset}`);
  out("  orbit pay http://localhost:8787/api/paid/market-pulse");
  out("  orbit pay http://localhost:8787/api/paid/route-quote --json");
  out("  orbit allow https://api.example.com --pay-to GABC… --label \"Weather API\"");
  out("  orbit limit --asset USDC --per-payment 0.05 --daily 1.00");
  out();
  out(`${c.dim}Stellar CLI plugin: make 'stellar-orbit' available on PATH, then 'stellar orbit pay <url>'.${c.reset}`);
}

function printPolicy(config: AppConfig, policy: Policy): void {
  banner();
  const state = policy.enabled ? `${c.lime}ARMED${c.reset}` : `${c.red}OFF${c.reset}`;
  out(`  guard      ${state}`);
  out(`  rails      ${policy.rails.length ? policy.rails.join(" · ") : `${c.red}none${c.reset}`}`);
  out(`  policy     ${path.relative(process.cwd(), policyPath(config))}`);
  out();
  out(`  ${c.bold}MERCHANTS${c.reset}`);
  if (policy.merchants.length === 0) out(`  ${c.amber}none — every payment will be refused${c.reset}`);
  for (const merchant of policy.merchants) {
    out(`  • ${merchant.label}`);
    out(`    ${merchant.host} → ${merchant.payTo}`);
  }
  out();
  out(`  ${c.bold}DAILY LIMITS (UTC)${c.reset}`);
  for (const [contract, limit] of Object.entries(policy.assetLimits)) {
    const asset = assetsFor(config.network).find((item) => item.contract === contract);
    const code = asset?.code ?? short(contract);
    const decimals = asset?.decimals ?? 7;
    const spent = spentTodayByAsset(readLedger(config).payments)[contract] ?? "0";
    out(`  ${code.padEnd(5)} ${formatFixed(spent, decimals, 4, 2)} spent  /  ${formatFixed(limit.daily, decimals, 4, 2)} daily  ·  ${formatFixed(limit.perPayment, decimals, 4, 2)} per payment`);
  }
  out();
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
async function cmdPay(config: AppConfig, parsed: Parsed): Promise<number> {
  const url = parsed.positionals[0];
  if (!url) throw new Error("Usage: orbit pay <url> [--data '<json>']");
  let method: string | undefined;
  let headers: Record<string, string> = { Accept: "application/json" };
  let body: string | undefined;
  if (parsed.flags.data !== undefined) {
    method = "POST";
    body = String(parsed.flags.data);
    headers["Content-Type"] = "application/json";
  }
  if (typeof parsed.flags.header === "string") {
    for (const pair of parsed.flags.header.split(";")) {
      const idx = pair.indexOf(":");
      if (idx > 0) headers[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
    }
  }
  const keypair = cliKeypair(config);
  const verbose = Boolean(parsed.flags.verbose);
  const release = await acquireLock(config);
  try {
    const policy = readPolicy(config);
    const ledger = readLedger(config);
    const outcome = await payWithPolicy({
      url,
      init: { method, headers, body },
      config,
      keypair,
      policy,
      spentToday: spentTodayByAsset(ledger.payments),
    });

    const record: PaymentRecord = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      status: outcome.kind === "paid" ? "settled" : outcome.kind === "blocked" ? "blocked" : "failed",
      rail: outcome.rail ?? outcome.challenge?.rail,
      source: "cli",
      resourceUrl: outcome.challenge?.resourceUrl ?? url,
      merchantLabel: outcome.challenge?.merchantLabel,
      merchantHost: outcome.challenge?.merchantHost ?? hostOfUrl(url),
      payTo: outcome.challenge?.payTo,
      assetCode: outcome.challenge?.assetCode,
      assetContract: outcome.challenge?.assetContract,
      assetDecimals: outcome.challenge?.assetDecimals,
      amountAtomic: outcome.challenge?.amountAtomic,
      transactionHash: outcome.receipt?.transactionHash,
      receiptReference: outcome.receipt?.reference,
      payer: outcome.receipt?.payer ?? keypair.publicKey(),
      latencyMs: outcome.latencyMs,
      reasons: outcome.decision?.reasons,
      checks: outcome.decision?.checks,
      dataPreview: outcome.ok ? outcome.data : undefined,
      error: outcome.error,
    };
    ledger.payments.unshift(record);
    ledger.payments = ledger.payments.slice(0, 200);
    writeLedger(config, ledger);

    if (parsed.flags.json) {
      out(JSON.stringify({ outcome, record }, null, 2));
      return outcome.ok ? 0 : outcome.kind === "blocked" ? 2 : 1;
    }

    banner();
    out(`  ${c.dim}${method ?? "GET"}${c.reset} ${url}`);
    if (outcome.kind === "free") {
      out(`  ${c.lime}✓${c.reset} No payment required — endpoint answered ${outcome.httpStatus}.`);
      out();
      out(formatResponse(outcome.data));
      return 0;
    }
    if (outcome.challenge) {
      const ch = outcome.challenge;
      out(`  ${c.cyan}◆ 402 challenge${c.reset}   ${ch.rail.toUpperCase()} · ${formatFixed(ch.amountAtomic, ch.assetDecimals, 4, 2)} ${ch.assetCode} → ${short(ch.payTo)}`);
    }
    if (outcome.decision) {
      for (const check of outcome.decision.checks) {
        if (!check.passed || verbose) {
          out(`  ${check.passed ? `${c.dim}✓` : `${c.red}✗`} ${check.label}${c.reset}${verbose ? ` ${c.dim}— ${check.detail}${c.reset}` : ""}`);
        }
      }
      if (outcome.decision.allowed && !verbose) out(`  ${c.lime}✓${c.reset} Policy firewall ${c.dim}· ${outcome.decision.checks.length}/${outcome.decision.checks.length} checks passed, nothing signed yet${c.reset}`);
    }

    if (outcome.kind === "blocked") {
      out();
      out(`  ${c.red}${c.bold}BLOCKED BY POLICY${c.reset}`);
      for (const reason of outcome.decision?.reasons ?? [outcome.error ?? "Blocked by policy"]) out(`  ${c.red}•${c.reset} ${reason}`);
      out();
      out(`  ${c.dim}No signature was created. No funds moved.${c.reset}`);
      return 2;
    }
    if (!outcome.ok) {
      out();
      out(`  ${c.red}${c.bold}PAYMENT FAILED${c.reset}`);
      out(`  ${outcome.error ?? "Unknown error"}`);
      if (outcome.text) out(`  ${c.dim}${outcome.text.slice(0, 240)}${c.reset}`);
      return 1;
    }

    const receipt = outcome.receipt;
    const hash = receipt?.transactionHash ?? receipt?.reference;
    out(`  ${c.lime}✓${c.reset} Settled on Stellar ${c.dim}· ${outcome.rail?.toUpperCase()} · ${(outcome.latencyMs / 1000).toFixed(1)}s${c.reset}`);
    if (hash) out(`    ${c.dim}tx${c.reset}  ${hash}`);
    out();
    out(formatResponse(outcome.data));
    return 0;
  } finally {
    release();
  }
}

function formatResponse(data: unknown, limit = 6000): string {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  if (!text) return `  ${c.dim}(empty response)${c.reset}`;
  const clipped = text.length > limit ? `${text.slice(0, limit)}\n… (${text.length - limit} more characters; use --json for the full body)` : text;
  return clipped
    .split("\n")
    .map((line) => `  ${c.cream}${line}${c.reset}`)
    .join("\n");
}

async function cmdBalances(config: AppConfig): Promise<number> {
  const keypair = cliKeypair(config);
  banner();
  out(`  wallet  ${keypair.publicKey()}`);
  try {
    const server = new Horizon.Server(config.horizonUrl);
    const account = await server.loadAccount(keypair.publicKey());
    const native = account.balances.find((balance: any) => balance.asset_type === "native");
    out(`  XLM     ${(native as any)?.balance ?? "0"}`);
    for (const asset of assetsFor(config.network)) {
      const line = account.balances.find((balance: any) => balance.asset_code === asset.code && balance.asset_issuer === asset.issuer);
      if (line) out(`  ${asset.code.padEnd(6)}  ${(line as any).balance}`);
    }
    out();
    return 0;
  } catch (error) {
    out(`  ${c.red}Could not load Horizon account:${c.reset} ${error instanceof Error ? error.message : error}`);
    return 1;
  }
}

function cmdInit(config: AppConfig, force: boolean): number {
  if (fs.existsSync(policyPath(config)) && !force) {
    throw new Error(`Policy already exists at ${policyPath(config)}. Use \`orbit init --force\` to replace it.`);
  }
  const merchants = [];
  if (config.payTo) {
    const url = new URL(config.publicUrl);
    merchants.push(merchantForUrl(url.toString(), config.payTo, "Orbit testnet endpoints"));
  }
  const policy = makeDefaultPolicy(merchants, defaultAssetLimits(config.network));
  writePolicy(config, policy);
  if (!fs.existsSync(ledgerPath(config))) writeLedger(config, { version: 1, payments: [] });
  out(`${c.lime}✓${c.reset} Wrote ${policyPath(config)}`);
  if (merchants.length === 0) out(`${c.amber}!${c.reset} No PAY_TO in the environment. Add a merchant with \`orbit allow\`.`);
  return 0;
}

async function cmdAllow(config: AppConfig, parsed: Parsed): Promise<number> {
  const url = parsed.positionals[0];
  const payTo = parsed.flags["pay-to"];
  if (!url || typeof payTo !== "string") throw new Error("Usage: orbit allow <url> --pay-to <G…|C…> [--label <name>]");
  if (!StrKey.isValidEd25519PublicKey(payTo) && !StrKey.isValidContract(payTo)) throw new Error("--pay-to must be a valid Stellar G… or C… address.");
  const policy = readPolicy(config);
  const host = hostOfUrl(url);
  if (!host) throw new Error("Could not parse a hostname from that URL.");
  const label = typeof parsed.flags.label === "string" ? parsed.flags.label : host;
  policy.merchants = policy.merchants.filter((merchant) => !(merchant.host === host && merchant.payTo === payTo));
  policy.merchants.push(merchantForUrl(url, payTo, label));
  writePolicy(config, policy);
  out(`${c.lime}✓${c.reset} Allowlisted ${label} (${host}) → ${short(payTo, 6, 6)}`);
  return 0;
}

async function cmdLimit(config: AppConfig, parsed: Parsed): Promise<number> {
  const code = String(parsed.flags.asset ?? "USDC");
  const asset = findAssetByCode(config.network, code);
  if (!asset) throw new Error(`Unknown asset "${code}" on ${config.network}.`);
  const perPaymentRaw = parsed.flags["per-payment"];
  const dailyRaw = parsed.flags.daily;
  if (typeof perPaymentRaw !== "string" || typeof dailyRaw !== "string") {
    throw new Error("Usage: orbit limit --asset USDC --per-payment 0.05 --daily 1.00");
  }
  const perPayment = decimalToAtomic(perPaymentRaw, asset.decimals);
  const daily = decimalToAtomic(dailyRaw, asset.decimals);
  if (BigInt(perPayment) <= 0n || BigInt(daily) <= 0n) throw new Error("Limits must be greater than zero.");
  if (BigInt(daily) < BigInt(perPayment)) throw new Error("Daily limit cannot be smaller than the per-payment limit.");
  const policy = readPolicy(config);
  policy.assetLimits[asset.contract] = { perPayment, daily };
  writePolicy(config, policy);
  out(`${c.lime}✓${c.reset} ${asset.code}: ${perPaymentRaw} per payment, ${dailyRaw} per UTC day`);
  return 0;
}

async function cmdRails(config: AppConfig, parsed: Parsed): Promise<number> {
  const policy = readPolicy(config);
  if (typeof parsed.flags.enable === "string") {
    const rails = parsed.flags.enable.split(",").map((rail) => rail.trim().toLowerCase());
    for (const rail of rails) if (rail !== "x402" && rail !== "mpp") throw new Error(`Unknown rail "${rail}". Use x402 or mpp.`);
    policy.rails = [...new Set([...policy.rails, ...(rails as Policy["rails"])])];
  }
  if (typeof parsed.flags.disable === "string") {
    const rails = parsed.flags.disable.split(",").map((rail) => rail.trim().toLowerCase());
    policy.rails = policy.rails.filter((rail) => !rails.includes(rail));
  }
  if (parsed.flags.enable === undefined && parsed.flags.disable === undefined) throw new Error("Usage: orbit rails --enable x402,mpp | --disable mpp");
  writePolicy(config, policy);
  out(`${c.lime}✓${c.reset} Rails: ${policy.rails.length ? policy.rails.join(", ") : "none (all payments blocked)"}`);
  return 0;
}

function cmdGuard(config: AppConfig, parsed: Parsed): number {
  const policy = readPolicy(config);
  const value = parsed.positionals[0];
  if (value !== "on" && value !== "off") throw new Error("Usage: orbit guard on|off");
  policy.enabled = value === "on";
  writePolicy(config, policy);
  out(`${value === "on" ? `${c.lime}✓${c.reset}` : `${c.amber}!${c.reset}`} Spending guard ${value === "on" ? "armed" : "disabled — all payments will be refused"}`);
  return 0;
}

async function main(): Promise<void> {
  loadEnv();
  const config = getConfig();
  const parsed = parseArgs(process.argv.slice(2));
  const command = parsed.positionals.shift();

  if (parsed.flags.version || command === "version") {
    out(`orbit ${VERSION}`);
    return;
  }
  if (!command || command === "help" || parsed.flags.help) {
    help();
    return;
  }

  let code = 0;
  switch (command) {
    case "pay":
      code = await cmdPay(config, parsed);
      break;
    case "policy": {
      const action = parsed.positionals[0] ?? "show";
      if (action === "path") out(policyPath(config));
      else if (action === "show") printPolicy(config, readPolicy(config));
      else throw new Error("Usage: orbit policy [show|path]");
      break;
    }
    case "init":
      code = cmdInit(config, Boolean(parsed.flags.force));
      break;
    case "allow":
      code = await cmdAllow(config, parsed);
      break;
    case "limit":
      code = await cmdLimit(config, parsed);
      break;
    case "rails":
      code = await cmdRails(config, parsed);
      break;
    case "guard":
      code = cmdGuard(config, parsed);
      break;
    case "balances":
      code = await cmdBalances(config);
      break;
    default:
      help();
      code = 1;
  }
  if (code !== 0) process.exitCode = code;
}

main().catch((error) => {
  err(`\n  ${c.red}error${c.reset}  ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
