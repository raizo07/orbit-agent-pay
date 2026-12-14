import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDollarSign,
  LockKeyhole,
  Route,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import type { ConsoleState } from "../../core/types";
import { fetchState } from "../lib/api";
import { CopyButton, Logo, RailBadge } from "../components/ui";
import { OrbitalVisual } from "../components/OrbitalVisual";

const QUICK_COMMAND = "pnpm orbit pay http://localhost:8787/api/paid/route-quote --json";

export function Landing() {
  const [live, setLive] = useState<ConsoleState | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchState()
      .then((state) => {
        if (!cancelled) setLive(state);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const usdc = live?.assets.find((asset) => asset.code === "USDC");
  const limit = usdc ? live?.policy.assetLimits[usdc.contract]?.daily : undefined;
  const spent = usdc ? live?.stats.spentToday[usdc.contract] : undefined;
  const latest = live?.payments.find((payment) => payment.status === "settled");

  return (
    <div className="landing">
      <header className="landing-nav-wrap">
        <nav className="landing-nav">
          <Logo />
          <div className="landing-links">
            <a href="#why">Why Orbit</a>
            <a href="#how">How it works</a>
            <a href="#stack">The stack</a>
            <a href="#cli">CLI</a>
          </div>
          <div className="landing-nav-actions">
            <Link to="/app/activity" className="nav-activity-link">
              Activity
            </Link>
            <Link to="/app" className="btn btn-primary btn-sm">
              Open console <ArrowUpRight size={14} />
            </Link>
          </div>
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <div className="hero-kicker">
              <span className="live-dot" />
              Stellar Hacks · Full Orbit 2026
            </div>
            <h1>
              Give your agents a wallet.
              <br />
              <span className="serif">Not a blank cheque.</span>
            </h1>
            <p className="hero-lead">
              Orbit is the checkout and spending firewall for AI agents on Stellar. One command pays any x402 or MPP endpoint — only inside the budgets,
              assets and merchants you approve, and only after the 402 challenge is understood.
            </p>
            <div className="hero-ctas">
              <Link to="/app" className="btn btn-primary btn-lg">
                Open mission control <ArrowRight size={17} />
              </Link>
              <a href="#cli" className="btn btn-ghost btn-lg">
                <Terminal size={16} /> See the CLI
              </a>
            </div>
            <div className="hero-command">
              <span className="prompt">$</span>
              <code>pnpm orbit pay &lt;url&gt;</code>
              <CopyButton text="pnpm orbit pay <url>" />
            </div>
            <div className="hero-footnote">
              <span>
                <span className="tiny-dot" /> Live on Stellar Testnet
              </span>
              <span>Real x402 + MPP settlement</span>
              <span>No mainnet funds touched</span>
            </div>
          </div>
          <div className="hero-visual">
            <OrbitalVisual
              latest={latest}
              networkId={live?.networkId ?? "stellar:testnet"}
              ready={live?.setup.ready}
              spentAtomic={spent}
              limitAtomic={limit}
              decimals={usdc?.decimals ?? 7}
            />
          </div>
        </section>

        <section className="trust-strip">
          <div className="trust-item">
            <span className="trust-mark">01</span>
            <span>x402 + MPP, one checkout</span>
          </div>
          <div className="trust-item">
            <span className="trust-mark">02</span>
            <span>Allowlist by host + payee</span>
          </div>
          <div className="trust-item">
            <span className="trust-mark">03</span>
            <span>Per-call and daily caps</span>
          </div>
          <div className="trust-item">
            <span className="trust-mark">04</span>
            <span>Every settlement has a hash</span>
          </div>
        </section>

        <section className="section problem-section" id="why">
          <div className="section-intro">
            <div className="eyebrow">The missing layer</div>
            <h2>
              Payment rails shipped.
              <br />
              <span className="serif">Guardrails didn't.</span>
            </h2>
            <p>
              2026 gave agents a way to pay. x402 and MPP made “HTTP 402, settled on Stellar” feel routine. What they don't decide is whether the agent
              <em> should </em>
              pay this merchant, this much, on this rail, right now. Orbit sits between the agent and its signing key.
            </p>
          </div>

          <div className="compare-grid">
            <article className="compare-card compare-bad">
              <div className="compare-label">
                <span className="compare-dot" /> Agent with a raw key
              </div>
              <h3>A blank cheque.</h3>
              <ul>
                <li>
                  <X size={15} /> Can pay any payee, any amount, on any rail.
                </li>
                <li>
                  <X size={15} /> One prompt injection can drain the whole float.
                </li>
                <li>
                  <X size={15} /> Limits live in a prompt — and prompts can be talked around.
                </li>
                <li>
                  <X size={15} /> You find out what it spent after the transaction.
                </li>
              </ul>
            </article>
            <article className="compare-card compare-good">
              <div className="compare-label">
                <span className="compare-dot" /> Agent with Orbit
              </div>
              <h3>A signed mandate.</h3>
              <ul>
                <li>
                  <Check size={15} /> Every call matches an allowlisted host and payee.
                </li>
                <li>
                  <Check size={15} /> Per-payment caps and a UTC daily budget are checked first.
                </li>
                <li>
                  <Check size={15} /> An unsupported rail, asset or price is refused before a signature exists.
                </li>
                <li>
                  <Check size={15} /> A blocked attempt leaves a reason, a record, and no transaction.
                </li>
              </ul>
            </article>
          </div>
        </section>

        <section className="section how-section" id="how">
          <div className="section-intro narrow">
            <div className="eyebrow">How it works</div>
            <h2>
              Four steps. <span className="serif">No blank cheque.</span>
            </h2>
          </div>
          <div className="steps-grid">
            <article className="step-card">
              <div className="step-number">01</div>
              <h3>Ask</h3>
              <p>One HTTP call. If the endpoint is free, you're done. If it's paid, Orbit reads the 402 and figures out which rail is talking.</p>
              <div className="step-art art-ask">
                <span className="art-method">GET</span>
                <span className="art-url">/api/paid/route-quote</span>
                <span className="art-code">402</span>
              </div>
            </article>
            <article className="step-card">
              <div className="step-number">02</div>
              <h3>Check</h3>
              <p>Amount, asset, rail, merchant, per-call cap and today's budget. The firewall runs before signing — not after settlement.</p>
              <div className="step-art art-check">
                <span>
                  <Check size={12} /> merchant
                </span>
                <span>
                  <Check size={12} /> rail
                </span>
                <span>
                  <Check size={12} /> budget
                </span>
              </div>
            </article>
            <article className="step-card">
              <div className="step-number">03</div>
              <h3>Pay</h3>
              <p>Orbit signs the exact authorization the endpoint asked for and settles on Stellar. The agent never touches the key.</p>
              <div className="step-art art-pay">
                <LockKeyhole size={15} />
                <span>0.01 USDC</span>
                <ArrowRight size={14} />
                <span className="art-wallet">GCN6…I2M3</span>
              </div>
            </article>
            <article className="step-card">
              <div className="step-number">04</div>
              <h3>Prove</h3>
              <p>You get the data back with a receipt. A settled call has a transaction hash. A blocked call has a reason and no signature.</p>
              <div className="step-art art-prove">
                <span className="art-hash">tx 7d57…b543</span>
                <span className="art-ok">settled</span>
              </div>
            </article>
          </div>
        </section>

        <section className="section bento-section" id="guardrails">
          <div className="section-intro">
            <div className="eyebrow">The firewall</div>
            <h2>
              Built to say <span className="serif">no</span> well.
            </h2>
            <p>Most payment tools optimise for the happy path. Orbit is designed around the moment before money moves.</p>
          </div>
          <div className="bento-grid">
            <article className="bento-card bento-wide bento-rails">
              <div className="bento-copy">
                <div className="bento-kicker">Unified rail</div>
                <h3>Two protocols. One request.</h3>
                <p>
                  x402 and MPP look different on the wire. Your agent shouldn't have to care. Orbit detects the 402, picks the registered client, and returns
                  the same receipt shape either way.
                </p>
              </div>
              <div className="bento-visual rail-visual">
                <div className="rail-stack">
                  <div className="rail-pill rail-pill-x402">
                    <RailBadge rail="x402" />
                    <span>PAYMENT-REQUIRED</span>
                  </div>
                  <div className="rail-pill rail-pill-mpp">
                    <RailBadge rail="mpp" />
                    <span>WWW-Authenticate: Payment</span>
                  </div>
                </div>
                <div className="rail-merge">
                  <span className="merge-line" />
                  <div className="merge-node">
                    <Sparkles size={16} />
                  </div>
                  <span className="merge-line" />
                </div>
                <div className="rail-dest">
                  <span className="eyebrow">settled</span>
                  <strong>Stellar</strong>
                  <span className="mono">~5s finality</span>
                </div>
              </div>
            </article>

            <article className="bento-card">
              <div className="bento-kicker">Deny by default</div>
              <h3>An allowlist, not a vibe.</h3>
              <p>
                A merchant has to match both the hostname and the receiving address. Unknown endpoints don't get a warning; they get a refusal.
              </p>
              <div className="mini-allowlist">
                <div className="allow-row allow-ok">
                  <span className="allow-dot" />
                  <div>
                    <strong>Orbit testnet endpoints</strong>
                    <span className="mono">localhost → GCN6…I2M3</span>
                  </div>
                  <Check size={14} />
                </div>
                <div className="allow-row allow-no">
                  <span className="allow-dot" />
                  <div>
                    <strong>random-api.xyz</strong>
                    <span className="mono">not on the list</span>
                  </div>
                  <X size={14} />
                </div>
              </div>
            </article>

            <article className="bento-card">
              <div className="bento-kicker">Pre-signature</div>
              <h3>The firewall runs first.</h3>
              <p>A refusal is cheap. Orbit evaluates the challenge before any credential is created, so a blocked call cannot be broadcast later.</p>
              <div className="mini-block-card">
                <div className="mini-block-top">
                  <span className="mono">Treasury Brief</span>
                  <span className="blocked-tag">blocked</span>
                </div>
                <div className="mini-block-line">
                  <span>per-payment</span>
                  <span className="mono">0.10 &gt; 0.05 USDC</span>
                </div>
                <div className="mini-block-footer">
                  <span>signatures created</span>
                  <strong>0</strong>
                </div>
              </div>
            </article>

            <article className="bento-card bento-wide bento-cli">
              <div className="bento-copy">
                <div className="bento-kicker">Local-first, agent-friendly</div>
                <h3>It fits in a terminal and in a loop.</h3>
                <p>
                  Use <code>orbit pay</code> directly, or install the Stellar CLI plugin and call it as <code>stellar orbit</code>. Add a URL from the
                  playground, print JSON with <code>--json</code>, and let the exit code do the talking.
                </p>
              </div>
              <div className="bento-terminal">
                <div className="terminal-bar">
                  <span className="terminal-dot" />
                  <span className="terminal-dot" />
                  <span className="terminal-dot" />
                  <span className="terminal-title">orbit</span>
                </div>
                <pre>
                  <span className="t-prompt">$</span> orbit pay http://localhost:8787/api/paid/market-pulse{"\n"}
                  <span className="t-muted">  ◆ 402 challenge   x402 · 0.02 USDC → GCN6…I2M3</span>
                  {"\n"}
                  <span className="t-ok">  ✓ policy firewall · 6/6 checks, nothing signed yet</span>
                  {"\n"}
                  <span className="t-ok">  ✓ settled on Stellar · 10.6s</span>
                  {"\n"}
                  <span className="t-muted">    tx da09e94b…b342c</span>
                </pre>
              </div>
            </article>

            <article className="bento-card bento-receipts">
              <div className="bento-kicker">Receipts, not promises</div>
              <h3>Every call leaves a trail.</h3>
              <p>The response comes with a settlement hash. The console keeps the reason for every block too — useful when an agent insists it paid.</p>
              <div className="mini-receipts">
                <div className="mini-receipt">
                  <span className="receipt-ok">settled</span>
                  <span className="mono">0.02 USDC</span>
                  <span className="mono muted">5138…5ab3</span>
                </div>
                <div className="mini-receipt">
                  <span className="receipt-ok">settled</span>
                  <span className="mono">0.01 USDC</span>
                  <span className="mono muted">6d6f…3f11</span>
                </div>
                <div className="mini-receipt">
                  <span className="receipt-blocked">blocked</span>
                  <span className="mono">0.10 USDC</span>
                  <span className="mono muted">above cap</span>
                </div>
              </div>
            </article>
          </div>
        </section>

        <section className="section stack-section" id="stack">
          <div className="section-intro narrow">
            <div className="eyebrow">The 2026 stack</div>
            <h2>
              Made for the rails that <span className="serif">just shipped.</span>
            </h2>
            <p>Orbit is a thin, focused layer on top of primitives Stellar shipped this year. It doesn't reinvent settlement; it puts a policy boundary in front of it.</p>
          </div>
          <div className="stack-grid">
            <article className="stack-card">
              <div className="stack-icon">
                <CircleDollarSign size={19} />
              </div>
              <div className="eyebrow">x402 · v2</div>
              <h3>Facilitated per-request payments</h3>
              <p>
                The agent signs a Soroban authorization for one token transfer. A facilitator verifies, sponsors testnet fees and settles. Orbit reads the
                challenge, checks policy, then signs.
              </p>
            </article>
            <article className="stack-card">
              <div className="stack-icon">
                <Route size={19} />
              </div>
              <div className="eyebrow">MPP · charge intent</div>
              <h3>Direct SAC transfers, no facilitator</h3>
              <p>
                MPP Charge turns a 402 into a Soroban SAC transfer. The client signs, the server verifies and broadcasts. Orbit handles the challenge and
                returns the Payment-Receipt.
              </p>
            </article>
            <article className="stack-card">
              <div className="stack-icon">
                <ShieldCheck size={19} />
              </div>
              <div className="eyebrow">Soroban tokens</div>
              <h3>Policy keyed by contract, not ticker</h3>
              <p>
                Caps are stored against the SEP-41 contract address, so an impostor asset with the same ticker cannot inherit a budget. The demo settles in
                testnet USDC; any SEP-41 asset can be added.
              </p>
            </article>
          </div>
          <div className="stack-note">
            <span className="tiny-dot" />
            <span>
              This build uses x402 v2, @stellar/mpp 0.7.1, Soroban token contracts and Horizon path finding. Testnet only in the hosted demo.
            </span>
          </div>
        </section>

        <section className="section try-section" id="cli">
          <div className="try-copy">
            <div className="eyebrow">Try it now</div>
            <h2>
              Point an agent at a URL.
              <br />
              <span className="serif">Keep the keys and the limits.</span>
            </h2>
            <p>
              Clone the repo, arm a testnet wallet, and open the console. The playground makes real x402 and MPP purchases; the premium endpoint is
              deliberately above the default cap so you can watch the firewall block it.
            </p>
            <div className="try-actions">
              <Link to="/app" className="btn btn-primary btn-lg">
                Open mission control <ArrowRight size={17} />
              </Link>
              <Link to="/app/playground" className="btn btn-ghost btn-lg">
                Jump to the playground
              </Link>
            </div>
            <div className="try-fineprint">
              <LockKeyhole size={14} />
              <span>
                Testnet USDC only. No real funds. Keys generated by setup stay in a gitignored <code>.env.local</code>.
              </span>
            </div>
          </div>
          <div className="try-command-card">
            <div className="terminal-bar">
              <span className="terminal-dot" />
              <span className="terminal-dot" />
              <span className="terminal-dot" />
              <span className="terminal-title">quickstart</span>
            </div>
            <div className="quickstart-lines">
              <div>
                <span className="qs-num">1</span>
                <code>pnpm install</code>
              </div>
              <div>
                <span className="qs-num">2</span>
                <code>pnpm setup:testnet</code>
              </div>
              <div>
                <span className="qs-num">3</span>
                <code>pnpm dev</code>
              </div>
              <div className="qs-pay">
                <span className="qs-num">4</span>
                <code>{QUICK_COMMAND}</code>
                <CopyButton text={QUICK_COMMAND} />
              </div>
            </div>
            <div className="quickstart-note">
              <ShieldCheck size={14} />
              <span>
                Setup reuses existing keys unless you pass <code>--force</code>.
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="footer-brand">
          <Logo />
          <p>Checkout and a spending firewall for agents on Stellar. Built for the 2026 Full Orbit hackathon.</p>
        </div>
        <div className="footer-links">
          <div>
            <span className="footer-label">Product</span>
            <Link to="/app">Mission control</Link>
            <Link to="/app/playground">Playground</Link>
            <Link to="/app/policy">Policy</Link>
          </div>
          <div>
            <span className="footer-label">Rails</span>
            <a href="https://developers.stellar.org/docs/build/agentic-payments/x402" target="_blank" rel="noreferrer">
              x402 on Stellar <ArrowUpRight size={12} />
            </a>
            <a href="https://developers.stellar.org/docs/build/agentic-payments/mpp" target="_blank" rel="noreferrer">
              MPP on Stellar <ArrowUpRight size={12} />
            </a>
            <a href="https://stellar.org" target="_blank" rel="noreferrer">
              Stellar.org <ArrowUpRight size={12} />
            </a>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© 2026 Orbit · testnet demo</span>
          <span>Not audited. Don't put mainnet funds behind a hackathon build.</span>
        </div>
      </footer>
    </div>
  );
}
