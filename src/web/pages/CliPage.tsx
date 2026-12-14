import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CircleDollarSign,
  Command,
  KeyRound,
  LockKeyhole,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { useOrbit } from "../lib/state";
import { CopyButton, PageHead, RailBadge, TxLink } from "../components/ui";
import { short } from "../lib/format";

const X402_TX = "da09e94bf27be561e0d2a8791ae80747816f7a8499af06af621479e5b66b342c";
const MPP_TX = "7d57a9d93c104f0a023a9ad9dd592269191664530fc867893f98ebed9f11b543";

const X402_TRANSCRIPT = `$ orbit pay http://localhost:8787/api/paid/market-pulse

◉ ORBIT / checkout with a spending firewall

  GET http://localhost:8787/api/paid/market-pulse
  ◆ 402 challenge   X402 · 0.02 USDC → GCN6WO…I2M3
  ✓ Policy firewall · 6/6 checks passed, nothing signed yet
  ✓ Settled on Stellar · X402 · 10.6s
    tx da09e94bf27be561e0d2a8791ae80747816f7a8499af06af621479e5b66b342c

  {
    "product": "Orbit DEX Pulse",
    "pair": "XLM/USDC",
    "quotes": [...]
  }`;

const MPP_TRANSCRIPT = `$ orbit pay 'http://localhost:8787/api/paid/route-quote?amount=250'

◉ ORBIT / checkout with a spending firewall

  GET http://localhost:8787/api/paid/route-quote?amount=250
  ◆ 402 challenge   MPP · 0.01 USDC → GCN6WO…I2M3
  ✓ Policy firewall · 6/6 checks passed, nothing signed yet
  ✓ Settled on Stellar · MPP · 8.3s
    tx 7d57a9d93c104f0a023a9ad9dd592269191664530fc867893f98ebed9f11b543

  {
    "product": "Orbit Route Quote",
    "sendAmountXlm": "250.0000000",
    "receiveAmountUsdc": "592.9624563",
    "minReceiveUsdc": "589.9976440"
  }`;

const BLOCKED_TRANSCRIPT = `$ orbit guard off
! Spending guard disabled — all payments will be refused

$ orbit pay http://localhost:8787/api/paid/market-pulse
  ◆ 402 challenge   X402 · 0.02 USDC → GCN6WO…I2M3
  ✗ Spending guard is on

  BLOCKED BY POLICY
  • Spending guard is on: The guard is disabled — every payment is refused.

  No signature was created. No funds moved.
  # exit code 2`;

const COMMANDS = [
  {
    code: "orbit pay <url>",
    title: "Pay any 402 endpoint",
    body: "Detects x402 or MPP, checks the local policy, signs only if it passes, prints the response and receipt. Add --json for machine output.",
  },
  {
    code: "orbit allow <url> --pay-to <addr>",
    title: "Grow the allowlist",
    body: "Adds a host + receiving address pair. Both must match for a payment to pass. Give it a label so the ledger stays readable.",
  },
  {
    code: "orbit limit --asset USDC --per-payment 0.05 --daily 1.00",
    title: "Set the caps",
    body: "Per-payment and rolling UTC daily limits, stored in atomic units against the SEP-41 contract. Daily cannot be below per-payment.",
  },
  {
    code: "orbit rails --enable x402,mpp",
    title: "Choose the rails",
    body: "Turn x402 or MPP off independently. A challenge on a disabled rail is refused before signing.",
  },
  {
    code: "orbit guard on|off",
    title: "Kill switch",
    body: "Off means every call is refused. Useful for demos, incident response, and proving the firewall is not a UI-only trick.",
  },
  {
    code: "orbit policy show",
    title: "Inspect the mandate",
    body: "Prints the armed state, allowlisted merchants, today's spend, and the per-call and daily limits for each asset.",
  },
  {
    code: "orbit balances",
    title: "See the float",
    body: "Reads the CLI wallet's live XLM and USDC balances from Horizon. The CLI wallet is separate from the console agent.",
  },
];

export function CliPage() {
  const { state } = useOrbit();
  const [tab, setTab] = useState<"x402" | "mpp" | "blocked">("mpp");
  if (!state) return null;
  const transcript = tab === "x402" ? X402_TRANSCRIPT : tab === "mpp" ? MPP_TRANSCRIPT : BLOCKED_TRANSCRIPT;
  const tx = tab === "x402" ? X402_TX : tab === "mpp" ? MPP_TX : undefined;

  return (
    <>
      <PageHead
        eyebrow="CLI & Stellar plugin"
        title={
          <>
            Checkout for <span className="serif">your terminal.</span>
          </>
        }
        description={
          <>
            The same unified x402 + MPP checkout and pre-signature firewall, running against a local key. Use it as <code>orbit pay</code>, or install it
            as a Stellar CLI plugin and call it as <code>stellar orbit</code>.
          </>
        }
        actions={
          <CopyButton text="pnpm orbit pay <url>" label="Copy command" className="btn btn-ghost" />
        }
      />

      <div className="cli-grid">
        <section className="panel cli-install-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Install</span>
              <h2>From clone to first paid call</h2>
            </div>
            <Terminal size={18} className="panel-head-icon" />
          </div>
          <ol className="install-steps">
            <li>
              <span className="install-num">1</span>
              <div>
                <strong>Install &amp; arm a testnet wallet</strong>
                <div className="inline-code"><span className="prompt">$</span><code>pnpm install && pnpm setup:testnet</code><CopyButton text="pnpm install && pnpm setup:testnet" compact /></div>
                <p>Writes gitignored testnet keys, opens USDC trustlines, buys a small USDC float, and creates <code>.orbit/policy.json</code>.</p>
              </div>
            </li>
            <li>
              <span className="install-num">2</span>
              <div>
                <strong>Start the API (and the console)</strong>
                <div className="inline-code"><span className="prompt">$</span><code>pnpm dev</code><CopyButton text="pnpm dev" compact /></div>
                <p>The API listens on <code>:8787</code>; Vite proxies it from <code>:5173</code>. For a single production server use <code>pnpm build && pnpm start</code>.</p>
              </div>
            </li>
            <li>
              <span className="install-num">3</span>
              <div>
                <strong>Pay something</strong>
                <div className="inline-code">
                  <span className="prompt">$</span>
                  <code>pnpm orbit pay http://localhost:8787/api/paid/market-pulse</code>
                  <CopyButton text="pnpm orbit pay http://localhost:8787/api/paid/market-pulse" compact />
                </div>
                <p>Or use <code>./dist/cli.js</code> after a build. Try <code>--json</code> to get machine-readable output.</p>
              </div>
            </li>
          </ol>

          <div className="plugin-callout">
            <div className="plugin-callout-icon">
              <Command size={18} />
            </div>
            <div>
              <div className="eyebrow">Stellar CLI plugin</div>
              <h3>Install the <code>stellar-orbit</code> binary</h3>
              <p>
                The Stellar CLI discovers executables named <code>stellar-&lt;name&gt;</code> on your PATH. This package ships both <code>orbit</code> and{" "}
                <code>stellar-orbit</code>, so linking it makes <code>stellar orbit</code> work.
              </p>
              <div className="inline-code">
                <span className="prompt">$</span>
                <code>pnpm build && pnpm link --global</code>
                <CopyButton text="pnpm build && pnpm link --global" compact />
              </div>
              <div className="inline-code">
                <span className="prompt">$</span>
                <code>stellar orbit pay http://localhost:8787/api/paid/route-quote</code>
                <CopyButton text="stellar orbit pay http://localhost:8787/api/paid/route-quote" compact />
              </div>
              <p className="plugin-note">
                <ShieldCheck size={13} />
                <span>
                  The plugin runs the same policy engine, reads the same <code>.orbit/policy.json</code> and signs with the same local CLI wallet.
                </span>
              </p>
              <p className="plugin-note">
                <Terminal size={13} />
                <span>
                  If global linking is blocked, symlink <code>dist/bin/index.js</code> into any PATH directory as <code>stellar-orbit</code>. See the
                  README for the exact command.
                </span>
              </p>
            </div>
          </div>
        </section>

        <section className="panel cli-transcript-panel">
          <div className="transcript-head">
            <div>
              <span className="eyebrow">Real transcript</span>
              <h2>Captured from this repo's testnet run</h2>
            </div>
            <span className="captured-date">2026-12-14 · testnet</span>
          </div>
          <div className="transcript-tabs" role="tablist" aria-label="Transcript examples">
            <button type="button" role="tab" aria-selected={tab === "mpp"} className={tab === "mpp" ? "active" : ""} onClick={() => setTab("mpp")}>
              <RailBadge rail="mpp" /> Route Quote
            </button>
            <button type="button" role="tab" aria-selected={tab === "x402"} className={tab === "x402" ? "active" : ""} onClick={() => setTab("x402")}>
              <RailBadge rail="x402" /> DEX Pulse
            </button>
            <button type="button" role="tab" aria-selected={tab === "blocked"} className={tab === "blocked" ? "active" : ""} onClick={() => setTab("blocked")}>
              <LockKeyhole size={13} /> Blocked
            </button>
          </div>
          <div className="terminal-window">
            <div className="terminal-bar">
              <span className="terminal-dot" />
              <span className="terminal-dot" />
              <span className="terminal-dot" />
              <span className="terminal-title">orbit · ~/orbit</span>
            </div>
            <pre className="cli-transcript">{transcript}</pre>
          </div>
          <div className="transcript-foot">
            {tx ? (
              <>
                <span className="mono">
                  tx {short(tx, 12, 8)}
                </span>
                <TxLink networkId={state.networkId} hash={tx} display="Open in Stellar Expert" />
              </>
            ) : (
              <span className="transcript-blocked-note">
                <ShieldCheck size={14} /> Exit code 2. No signature. No transaction hash.
              </span>
            )}
            <span className="transcript-source">The CLI signs with its own funded testnet wallet (CLI_AGENT_SECRET), separate from the console agent.</span>
          </div>
        </section>
      </div>

      <section className="cli-command-section">
        <div className="section-intro compact">
          <div className="eyebrow">Command reference</div>
          <h2>Small surface area. <span className="serif">Sharp defaults.</span></h2>
        </div>
        <div className="command-grid">
          {COMMANDS.map((command) => (
            <article className="command-card" key={command.code}>
              <div className="command-code">
                <code>{command.code}</code>
                <CopyButton text={command.code} compact />
              </div>
              <strong>{command.title}</strong>
              <p>{command.body}</p>
            </article>
          ))}
        </div>
      </section>

      <div className="cli-principles">
        <article className="panel principle-card">
          <div className="principle-icon">
            <KeyRound size={18} />
          </div>
          <h3>Keys never leave your machine.</h3>
          <p>The CLI wallet is read from <code>.env.local</code> or <code>ORBIT_SECRET</code>. No hosted service sees the secret; the API only sees the signed credential.</p>
        </article>
        <article className="panel principle-card">
          <div className="principle-icon">
            <LockKeyhole size={18} />
          </div>
          <h3>Fail closed, exit loudly.</h3>
          <p>A blocked call exits with code 2 and prints every failing check. Scripts can branch on it. No signature is created when the policy says no.</p>
        </article>
        <article className="panel principle-card">
          <div className="principle-icon">
            <CircleDollarSign size={18} />
          </div>
          <h3>One ledger per wallet.</h3>
          <p>The CLI keeps its own spent-today ledger in <code>.orbit/ledger.json</code> and takes a filesystem lock so two CLI processes cannot race a daily cap.</p>
        </article>
      </div>

      <div className="panel cli-back-cta">
        <div>
          <span className="eyebrow">Now watch it in the console</span>
          <h3>The hosted agent uses the same engine with the console policy.</h3>
        </div>
        <Link to="/app/playground" className="btn btn-primary">
          Open the playground <ArrowRight size={15} />
        </Link>
      </div>
    </>
  );
}
