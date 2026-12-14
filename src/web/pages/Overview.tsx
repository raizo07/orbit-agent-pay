import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  CircleDollarSign,
  Clock3,
  Gauge,
  LockKeyhole,
  Play,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useOrbit } from "../lib/state";
import { BudgetRing, CopyButton, EmptyState, EndpointGlyph, PageHead, RailBadge, StatusBadge, TxLink } from "../components/ui";
import { amount, clampPercent, clockTime, displayAmount, explorerAccount, formatFixed, percent, price as fmtPrice, relativeTime, short, usdc, utcReset } from "../lib/format";
import { subtractAtomic } from "../../core/units";

export function Overview() {
  const { state } = useOrbit();
  if (!state) return null;
  const usdcAsset = state.assets.find((asset) => asset.code === "USDC");
  const limit = usdcAsset ? state.policy.assetLimits[usdcAsset.contract] : undefined;
  const decimals = usdcAsset?.decimals ?? 7;
  const spentToday = usdcAsset ? state.stats.spentToday[usdcAsset.contract] ?? "0" : "0";
  const perPayment = limit?.perPayment;
  const daily = limit?.daily;
  const spentNum = Number(spentToday) / 10 ** decimals;
  const dailyNum = daily ? Number(daily) / 10 ** decimals : 0;
  const pct = clampPercent(spentNum, dailyNum);
  const remaining = subtractAtomic(daily ?? "0", spentToday);
  const guardOn = state.policy.enabled;
  const balances = state.agent.balances;
  const usdcBalance = balances?.assets?.USDC;
  const endpoints = state.endpoints;
  const recent = state.payments.slice(0, 5);

  return (
    <>
      <PageHead
        eyebrow="Overview"
        title={
          <>
            Every call, <span className="serif">accounted for.</span>
          </>
        }
        description={
          <>
            The live wallet, the firewall and the ledger for your agent. Settled payments count against today's budget; blocked calls never get a signature.
          </>
        }
        actions={
          <Link to="/app/playground" className="btn btn-primary">
            <Play size={15} /> Run a paid call
          </Link>
        }
      />

      <div className="overview-top-grid">
        <section className="panel budget-panel">
          <div className="budget-copy">
            <div className="panel-eyebrow-row">
              <span className="eyebrow">Today's budget · UTC</span>
              <span className={`guard-state ${guardOn ? "guard-state-on" : "guard-state-off"}`}>
                {guardOn ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                {guardOn ? "Guard armed" : "Guard disabled"}
              </span>
            </div>
            <div className="budget-amount">
              {formatFixed(spentToday, decimals, 2)} <small>/ {daily ? formatFixed(daily, decimals, 2) : "0.00"} USDC</small>
            </div>
            <p className="budget-description">
              {state.stats.settledCount === 0
                ? "No settled calls today yet. Your first paid call will show up here and draw down this bar."
                : `${state.stats.settledCount} settled call${state.stats.settledCount === 1 ? "" : "s"} on this console have drawn down today's budget. The guard checks remaining headroom before signing.`}
            </p>
            <div className="budget-progress">
              <div className="budget-progress-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="budget-facts">
              <div>
                <span>Remaining</span>
                <strong>{displayAmount(remaining, decimals, 4)} USDC</strong>
              </div>
              <div>
                <span>Per-call cap</span>
                <strong>{perPayment ? displayAmount(perPayment, decimals, 4) : "—"} USDC</strong>
              </div>
              <div>
                <span>Resets in</span>
                <strong>{utcReset()}</strong>
              </div>
            </div>
          </div>
          <div className="budget-visual">
            <BudgetRing pct={pct} size={158} stroke={11} tone={pct > 90 ? "red" : pct > 65 ? "amber" : "lime"} center={`${Math.round(pct)}%`} sub="used" />
            <div className="budget-ring-caption">
              <span className="tiny-dot" /> live budget pace
            </div>
          </div>
        </section>

        <section className="panel guard-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Firewall</span>
              <h2>Guard posture</h2>
            </div>
            <Link to="/app/policy" className="text-link">
              Edit <ArrowUpRight size={13} />
            </Link>
          </div>
          <div className="guard-facts">
            <div className="guard-fact">
              <span className="guard-fact-icon guard-ok">
                <ShieldCheck size={15} />
              </span>
              <div>
                <strong>{guardOn ? "Armed" : "Disabled"}</strong>
                <span>{guardOn ? "Policy checks run before every signature." : "All payments will be refused."}</span>
              </div>
            </div>
            <div className="guard-fact">
              <span className="guard-fact-icon">
                <LockKeyhole size={15} />
              </span>
              <div>
                <strong>{state.policy.merchants.length} approved merchant{state.policy.merchants.length === 1 ? "" : "s"}</strong>
                <span>{state.policy.merchants.map((merchant) => merchant.host).join(", ") || "None yet — every payment is blocked."}</span>
              </div>
            </div>
            <div className="guard-fact">
              <span className="guard-fact-icon">
                <CircleDollarSign size={15} />
              </span>
              <div>
                <strong>{Object.keys(state.policy.assetLimits).length} budgeted asset{Object.keys(state.policy.assetLimits).length === 1 ? "" : "s"}</strong>
                <span>{usdcAsset?.code ?? "USDC"} is checked against a per-call cap and a daily UTC limit.</span>
              </div>
            </div>
            <div className="guard-fact">
              <span className="guard-fact-icon">
                <ReceiptText size={15} />
              </span>
              <div>
                <strong>{state.policy.rails.length === 2 ? "x402 + MPP" : state.policy.rails.join(", ") || "No rails"}</strong>
                <span>{state.policy.rails.length === 2 ? "Both payment rails are open." : "Only the enabled rails can be used."}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <div className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-icon">
            <CircleDollarSign size={16} />
          </div>
          <span className="kpi-label">Settled volume</span>
          <div className="kpi-value">{usdc(state.stats.totalSettledAtomic, decimals, 2)}</div>
          <span className="kpi-foot">all-time on this console</span>
        </article>
        <article className="kpi-card">
          <div className="kpi-icon">
            <ReceiptText size={16} />
          </div>
          <span className="kpi-label">Settled calls</span>
          <div className="kpi-value">{state.stats.settledCount}</div>
          <span className="kpi-foot">
            {state.stats.successRate === null ? "no attempts yet" : `${percent(state.stats.successRate)} of completed attempts`}
          </span>
        </article>
        <article className="kpi-card">
          <div className="kpi-icon">
            <Clock3 size={16} />
          </div>
          <span className="kpi-label">Avg settle time</span>
          <div className="kpi-value">
            {state.stats.avgLatencyMs === null ? "—" : (state.stats.avgLatencyMs / 1000).toFixed(1)}
            {state.stats.avgLatencyMs !== null && <small>s</small>}
          </div>
          <span className="kpi-foot">402 challenge to receipt</span>
        </article>
        <article className="kpi-card">
          <div className="kpi-icon kpi-icon-amber">
            <ShieldAlert size={16} />
          </div>
          <span className="kpi-label">Blocked by guard</span>
          <div className="kpi-value">{state.stats.blockedCount}</div>
          <span className="kpi-foot">no signature was created</span>
        </article>
      </div>

      <div className="overview-main-grid">
        <section className="panel activity-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">Ledger</span>
              <h2>Recent activity</h2>
            </div>
            <Link to="/app/activity" className="text-link">
              View all <ArrowRight size={13} />
            </Link>
          </div>
          {recent.length === 0 ? (
            <EmptyState
              title="No paid calls yet"
              body="Run a call from the playground. It will settle on Stellar testnet in a few seconds, then appear here with a hash."
              action={
                <Link to="/app/playground" className="btn btn-primary btn-sm">
                  <Play size={14} /> Open playground
                </Link>
              }
            />
          ) : (
            <div className="pay-list">
              <div className="pay-list-head">
                <span>Call</span>
                <span>Rail</span>
                <span>Amount</span>
                <span>Status</span>
                <span>Settled</span>
              </div>
              {recent.map((payment) => (
                <div className="pay-row" key={payment.id}>
                  <div className="pay-call">
                    <span className="pay-call-icon">
                      <EndpointGlyph icon={endpoints.find((endpoint) => endpoint.id === payment.endpointId)?.icon ?? "activity"} size={15} />
                    </span>
                    <div>
                      <strong>{payment.endpointTitle ?? "Paid call"}</strong>
                      <span className="mono">{clockTime(payment.createdAt)} · {relativeTime(payment.createdAt)}</span>
                    </div>
                  </div>
                  <div>{payment.rail ? <RailBadge rail={payment.rail} /> : <span className="faint">—</span>}</div>
                  <div className="mono pay-amount">{amount(payment.amountAtomic, payment.assetDecimals ?? 7, 2)} <span className="faint">USDC</span></div>
                  <div><StatusBadge status={payment.status} /></div>
                  <div>{payment.transactionHash ? <TxLink networkId={state.networkId} hash={payment.transactionHash} /> : <span className="faint">{payment.status === "blocked" ? "no signature" : "—"}</span>}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="overview-side">
          <section className="panel agent-panel">
            <div className="agent-panel-glow" aria-hidden="true" />
            <div className="panel-head">
              <div>
                <span className="eyebrow">Wallet</span>
                <h2>Agent float</h2>
              </div>
              <span className="onchain-pill">
                <span className="tiny-dot" /> live from Horizon
              </span>
            </div>
            <div className="agent-address-box">
              <span className="mono">{short(state.agent.address, 10, 6)}</span>
              {state.agent.address && <CopyButton text={state.agent.address} compact />}
            </div>
            <div className="balance-grid">
              <div className="balance-tile">
                <span className="balance-label">USDC</span>
                <strong>{usdcBalance ? Number(usdcBalance).toLocaleString(undefined, { maximumFractionDigits: 4 }) : "—"}</strong>
                <span className="balance-foot">stable float · 7 decimals</span>
              </div>
              <div className="balance-tile">
                <span className="balance-label">XLM</span>
                <strong>{balances?.xlm ? Number(balances.xlm).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"}</strong>
                <span className="balance-foot">fees &amp; reserves</span>
              </div>
            </div>
            {balances?.error && <p className="inline-error">Horizon: {balances.error}</p>}
            <a className="wallet-link" href={explorerAccount(state.networkId, state.agent.address)} target="_blank" rel="noreferrer">
              Open wallet on Stellar Expert <ArrowUpRight size={13} />
            </a>
          </section>

          <section className="panel endpoints-mini-panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Catalog</span>
                <h2>Paid endpoints</h2>
              </div>
              <Link to="/app/endpoints" className="text-link">
                All <ArrowRight size={13} />
              </Link>
            </div>
            <div className="endpoint-mini-list">
              {endpoints.map((endpoint) => {
                const overCap = perPayment && BigInt(endpoint.priceAtomic) > BigInt(perPayment);
                return (
                  <Link to="/app/playground" key={endpoint.id} className="endpoint-mini">
                    <span className={`endpoint-mini-icon accent-${endpoint.accent}`}>
                      <EndpointGlyph icon={endpoint.icon} size={16} />
                    </span>
                    <div>
                      <strong>{endpoint.title}</strong>
                      <span className="mono">
                        {fmtPrice(endpoint.priceAtomic)} USDC · {endpoint.rail}
                      </span>
                    </div>
                    {overCap ? <LockKeyhole size={14} className="over-cap-icon" /> : <Play size={14} className="mini-play" />}
                  </Link>
                );
              })}
            </div>
            <div className="endpoint-mini-note">
              <Gauge size={13} /> {perPayment ? `${fmtPrice(perPayment)} USDC per-call cap active` : "No per-call cap set"}
            </div>
          </section>

          <section className="panel side-tip">
            <div className="side-tip-icon">
              <Wallet size={16} />
            </div>
            <div>
              <strong>{state.policy.merchants.length === 0 ? "Allowlist is empty" : "Only approved payees can be paid"}</strong>
              <p>
                Merchant matching checks both hostname and receiving address. Manage local allowlists with <code>orbit allow</code>.
              </p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
