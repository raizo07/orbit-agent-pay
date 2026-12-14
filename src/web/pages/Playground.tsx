import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LockKeyhole,
  Play,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { EndpointCatalogItem, PolicyCheck } from "../../core/types";
import { useOrbit } from "../lib/state";
import { payEndpoint, preflightEndpoint, type PayResponse, type PreflightResponse } from "../lib/api";
import { useToast } from "../lib/toast";
import { CheckMark, CopyButton, EndpointGlyph, PageHead, RailBadge, TxLink } from "../components/ui";
import { displayAmount, formatAtomic, price as fmtPrice, short } from "../lib/format";

function pretty(data: unknown): string {
  if (data === undefined) return "";
  if (typeof data === "string") {
    try {
      return JSON.stringify(JSON.parse(data), null, 2);
    } catch {
      return data;
    }
  }
  return JSON.stringify(data, null, 2);
}

function Checks({ checks }: { checks: PolicyCheck[] }) {
  return (
    <div className="checks-list">
      {checks.map((check) => (
        <div className={`check-row ${check.passed ? "check-row-pass" : "check-row-fail"}`} key={check.id}>
          <CheckMark passed={check.passed} />
          <div>
            <strong>{check.label}</strong>
            <span>{check.detail}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function FlowSteps({ steps }: { steps: NonNullable<PayResponse["outcome"]>["steps"] }) {
  return (
    <ol className="flow-list">
      {steps.map((item, index) => (
        <li className={`flow-step flow-${item.status}`} key={`${item.id}-${index}`}>
          <div className="flow-rail">
            <span className="flow-dot">{item.status === "ok" ? "✓" : item.status === "blocked" ? "!" : item.status === "error" ? "×" : String(index + 1)}</span>
            {index < steps.length - 1 && <span className="flow-line" />}
          </div>
          <div className="flow-copy">
            <strong>{item.label}</strong>
            <span>{item.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Playground() {
  const { state, refresh } = useOrbit();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const queryEndpoint = searchParams.get("endpoint");
  const [selectedId, setSelectedId] = useState<string>(
    () => state?.endpoints.find((endpoint) => endpoint.id === queryEndpoint)?.id ?? state?.endpoints[0]?.id ?? "market-pulse",
  );
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<PayResponse | null>(null);
  const [preflight, setPreflight] = useState<PreflightResponse | null>(null);
  const [clientError, setClientError] = useState<string | null>(null);

  useEffect(() => {
    if (state && !state.endpoints.some((endpoint) => endpoint.id === selectedId) && state.endpoints[0]) {
      setSelectedId(state.endpoints[0].id);
    }
  }, [state, selectedId]);

  useEffect(() => {
    if (queryEndpoint && state?.endpoints.some((endpoint) => endpoint.id === queryEndpoint)) {
      setSelectedId(queryEndpoint);
      setResult(null);
      setPreflight(null);
      setClientError(null);
    }
    // Only react when the URL's endpoint changes. Refreshing state must not
    // erase a receipt or a dry-run trace that the user is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryEndpoint]);

  const selected = useMemo(() => state?.endpoints.find((endpoint) => endpoint.id === selectedId) ?? state?.endpoints[0], [state, selectedId]);
  if (!state || !selected) return null;

  const usdcAsset = state.assets.find((asset) => asset.code === "USDC");
  const limit = usdcAsset ? state.policy.assetLimits[usdcAsset.contract] : undefined;
  const decimals = usdcAsset?.decimals ?? 7;
  const float = state.agent.balances?.assets?.USDC;
  const spentToday = usdcAsset ? state.stats.spentToday[usdcAsset.contract] ?? "0" : "0";
  const daily = limit?.daily ?? "0";
  const remaining = BigInt(daily) > BigInt(spentToday) ? (BigInt(daily) - BigInt(spentToday)).toString() : "0";
  const overCap = limit ? BigInt(selected.priceAtomic) > BigInt(limit.perPayment) : false;
  const guardOff = !state.policy.enabled;
  const railOff = !state.policy.rails.includes(selected.rail);

  function choose(endpoint: EndpointCatalogItem) {
    setSelectedId(endpoint.id);
    setResult(null);
    setPreflight(null);
    setClientError(null);
  }

  async function handlePay() {
    if (!selected) return;
    setPaying(true);
    setResult(null);
    setPreflight(null);
    setClientError(null);
    try {
      const response = await payEndpoint(selected.id);
      setResult(response);
      if (response.ok) toast(`${selected.title} settled on Stellar`, "success");
      else if (response.kind === "blocked") toast("Blocked by the spending firewall — nothing signed", "info");
      else toast(response.error ?? "Payment failed", "error");
      await refresh(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Payment request failed.";
      setClientError(message);
      toast(message, "error");
    } finally {
      setPaying(false);
    }
  }

  async function handleCheck() {
    if (!selected) return;
    setChecking(true);
    setResult(null);
    setPreflight(null);
    setClientError(null);
    try {
      const response = await preflightEndpoint(selected.id);
      setPreflight(response);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Preflight failed.";
      setClientError(message);
      toast(message, "error");
    } finally {
      setChecking(false);
    }
  }

  const outcome = result?.outcome;
  const checks = outcome?.decision?.checks ?? preflight?.decision?.checks ?? [];
  const rawSteps = outcome?.steps ?? [];
  const rail = outcome?.rail ?? result?.record?.rail ?? preflight?.challenge?.rail ?? selected.rail;

  return (
    <>
      <PageHead
        eyebrow="Playground"
        title={
          <>
            A real purchase, <span className="serif">one click away.</span>
          </>
        }
        description={
          <>
            Each successful call signs a real testnet payment. Choose an endpoint, watch the 402 decode, watch policy run, then inspect the receipt. The
            premium brief is priced above the default cap on purpose.
          </>
        }
        actions={
          <div className="wallet-hint">
            <div>
              <span className="mono">AGENT FLOAT</span>
              <strong>{float ? Number(float).toLocaleString(undefined, { maximumFractionDigits: 4 }) : "—"} USDC</strong>
            </div>
            <div>
              <span className="mono">TODAY REMAINING</span>
              <strong>{displayAmount(remaining, decimals, 4)} USDC</strong>
            </div>
          </div>
        }
      />

      <div className="playground-grid">
        <aside className="endpoint-picker">
          <div className="picker-head">
            <span className="eyebrow">Pick a paid call</span>
            <span className="mono">{state.endpoints.length} endpoints</span>
          </div>
          <div className="picker-list">
            {state.endpoints.map((endpoint, index) => {
              const active = endpoint.id === selected.id;
              const endpointOverCap = limit ? BigInt(endpoint.priceAtomic) > BigInt(limit.perPayment) : false;
              return (
                <button
                  type="button"
                  key={endpoint.id}
                  className={`picker-card ${active ? "picker-active" : ""}`}
                  onClick={() => choose(endpoint)}
                  aria-pressed={active}
                >
                  <div className="picker-card-top">
                    <span className={`endpoint-icon accent-${endpoint.accent}`}>
                      <EndpointGlyph icon={endpoint.icon} size={17} />
                    </span>
                    <span className="picker-index mono">0{index + 1}</span>
                  </div>
                  <div className="picker-title-row">
                    <strong>{endpoint.title}</strong>
                    <RailBadge rail={endpoint.rail} />
                  </div>
                  <p>{endpoint.tagline}</p>
                  <div className="picker-foot">
                    <span className="picker-price">{fmtPrice(endpoint.priceAtomic)} USDC</span>
                    {endpointOverCap ? (
                      <span className="picker-warn">
                        <LockKeyhole size={12} /> over cap
                      </span>
                    ) : (
                      <span className="picker-ok">within cap</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="picker-policy-box">
            <ShieldCheck size={15} />
            <div>
              <strong>Every run checks the same policy.</strong>
              <p>
                Guards are evaluated before signing. Failed checks show up below with a reason and an empty signature log.
              </p>
              <Link to="/app/policy" className="text-link">
                Adjust the firewall <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        </aside>

        <section className="panel play-card">
          <div className="play-head">
            <div className="play-head-main">
              <span className={`endpoint-icon endpoint-icon-lg accent-${selected.accent}`}>
                <EndpointGlyph icon={selected.icon} size={20} />
              </span>
              <div>
                <div className="play-title-row">
                  <h2>{selected.title}</h2>
                  <RailBadge rail={selected.rail} />
                  <span className="play-price">{fmtPrice(selected.priceAtomic)} USDC</span>
                </div>
                <p>{selected.description}</p>
              </div>
            </div>
            <div className="url-bar">
              <span className="url-method">{selected.method}</span>
              <code>{selected.url}</code>
              <CopyButton text={selected.url} compact />
            </div>
          </div>

          <div className="play-action-row">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void handlePay()} disabled={paying || checking}>
              {paying ? <Loader2 size={17} className="spin" /> : <Play size={16} />}
              {paying ? "Negotiating & settling…" : `Pay ${fmtPrice(selected.priceAtomic)} USDC`}
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={() => void handleCheck()} disabled={paying || checking}>
              {checking ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
              {checking ? "Checking…" : "Check without signing"}
            </button>
            {(overCap || guardOff || railOff) && (
              <div className="preflight-warning">
                <LockKeyhole size={14} />
                <span>
                  {!guardOff && !railOff && overCap
                    ? `Price is above the per-call cap of ${formatAtomic(limit?.perPayment, decimals, 2)} USDC. The guard should block this until you raise the cap.`
                    : guardOff
                      ? "The spending guard is off. Every payment will be refused."
                      : `${selected.rail.toUpperCase()} is disabled in your policy.`}
                </span>
              </div>
            )}
          </div>

          <div className="play-content">
            {clientError && (
              <div className="result-banner result-error">
                <span className="result-icon">
                  <XCircle size={18} />
                </span>
                <div>
                  <strong>Request failed</strong>
                  <p>{clientError}</p>
                </div>
              </div>
            )}

            {paying && (
              <div className="flight-card">
                <div className="flight-orbit">
                  <span />
                </div>
                <div>
                  <strong>Payment in flight</strong>
                  <p>Decoding the 402, checking policy, signing one authorization, waiting for Stellar to confirm. Usually 5–12 seconds.</p>
                  <div className="flight-steps">
                    <span className="flight-step flight-active">
                      <span className="flight-dot" /> 402 challenge
                    </span>
                    <span className="flight-step flight-active">
                      <span className="flight-dot" /> policy firewall
                    </span>
                    <span className="flight-step flight-active">
                      <span className="flight-dot" /> Stellar settlement
                    </span>
                  </div>
                </div>
              </div>
            )}

            {!paying && !clientError && result && outcome && (
              <>
                <div className={`result-banner ${result.ok ? "result-ok" : result.kind === "blocked" ? "result-blocked" : "result-error"}`}>
                  <span className="result-icon">
                    {result.ok ? <CheckCircle2 size={18} /> : result.kind === "blocked" ? <ShieldAlert size={18} /> : <XCircle size={18} />}
                  </span>
                  <div>
                    <strong>{result.ok ? "Settled on Stellar" : result.kind === "blocked" ? "Blocked by policy — nothing signed" : "Payment failed"}</strong>
                    <p>
                      {result.ok
                        ? `${formatAtomic(outcome.challenge?.amountAtomic, outcome.challenge?.assetDecimals ?? decimals, 4)} ${outcome.challenge?.assetCode ?? "USDC"} settled via ${rail?.toUpperCase()} in ${(outcome.latencyMs / 1000).toFixed(1)}s.`
                        : result.kind === "blocked"
                          ? "The firewall refused this challenge before creating a credential. No funds moved."
                          : result.error ?? "The payment could not be completed."}
                    </p>
                  </div>
                  {result.ok && outcome.receipt?.transactionHash && (
                    <TxLink networkId={state.networkId} hash={outcome.receipt.transactionHash} display="view tx" />
                  )}
                </div>

                <div className="play-result-grid">
                  <div>
                    <div className="result-section-head">
                      <span className="eyebrow">Trace</span>
                      <span className="mono">{outcome.latencyMs}ms</span>
                    </div>
                    {rawSteps.length > 0 && <FlowSteps steps={rawSteps} />}
                    {checks.length > 0 && (
                      <>
                        <div className="result-section-head checks-head">
                          <span className="eyebrow">Firewall checks</span>
                          <span className="mono">
                            {checks.filter((check) => check.passed).length}/{checks.length} passed
                          </span>
                        </div>
                        <Checks checks={checks} />
                      </>
                    )}
                    {result.kind === "blocked" && (
                      <Link to="/app/policy" className="btn btn-ghost btn-sm blocked-cta">
                        Change policy &amp; try again <ArrowRight size={14} />
                      </Link>
                    )}
                  </div>
                  <div className="play-output">
                    {result.ok && outcome.data !== undefined ? (
                      <>
                        <div className="code-head">
                          <span className="code-dots">
                            <i />
                            <i />
                            <i />
                          </span>
                          <span className="mono">200 · response body</span>
                          <span className="mono status-text">paid</span>
                        </div>
                        <pre className="code-block">{pretty(outcome.data)}</pre>
                        {outcome.receipt && (
                          <div className="receipt-row">
                            <span className="eyebrow">Receipt</span>
                            <span className="mono">{outcome.receipt.rail.toUpperCase()}</span>
                            <span className="mono">{short(outcome.receipt.transactionHash ?? outcome.receipt.reference, 10, 6)}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="no-output">
                        <span className="no-output-icon">{result.kind === "blocked" ? <LockKeyhole size={20} /> : <AlertTriangle size={20} />}</span>
                        <strong>{result.kind === "blocked" ? "No response body" : "No data returned"}</strong>
                        <p>
                          {result.kind === "blocked"
                            ? "The endpoint was never paid, so it never returned the premium content. That's the point."
                            : "The call did not complete. Check the trace for the failure point."}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {!paying && !result && preflight && (
              <>
                <div className={`result-banner ${preflight.ok ? "result-neutral" : "result-error"}`}>
                  <span className="result-icon">{preflight.ok ? <ShieldCheck size={18} /> : <XCircle size={18} />}</span>
                  <div>
                    <strong>{preflight.ok ? "Dry run: challenge understood, nothing signed" : "Dry run could not complete"}</strong>
                    <p>
                      {preflight.ok
                        ? preflight.decision?.allowed
                          ? "This call would pass your policy. Press pay to turn it into a real testnet settlement."
                          : "This call would be blocked. The checks below explain why."
                        : preflight.message ?? preflight.error ?? "Unknown error."}
                    </p>
                  </div>
                </div>
                {preflight.ok && (
                  <div className="play-result-grid">
                    <div>
                      <div className="result-section-head">
                        <span className="eyebrow">Challenge</span>
                        <span className="mono">no credential created</span>
                      </div>
                      <div className="challenge-summary">
                        <div>
                          <span>Rail</span>
                          <strong>{preflight.challenge?.rail === "x402" ? "x402" : "MPP"}</strong>
                        </div>
                        <div>
                          <span>Amount</span>
                          <strong>{formatAtomic(preflight.challenge?.amountAtomic, preflight.challenge?.assetDecimals ?? 7, 4)} {preflight.challenge?.assetCode}</strong>
                        </div>
                        <div>
                          <span>Payee</span>
                          <strong className="mono">{short(preflight.challenge?.payTo, 8, 6)}</strong>
                        </div>
                        <div>
                          <span>Host</span>
                          <strong className="mono">{preflight.challenge?.merchantHost}</strong>
                        </div>
                      </div>
                      <div className="result-section-head checks-head">
                        <span className="eyebrow">Firewall checks</span>
                        <span className="mono">
                          {preflight.decision?.checks.filter((check) => check.passed).length}/{preflight.decision?.checks.length} passed
                        </span>
                      </div>
                      {preflight.decision && <Checks checks={preflight.decision.checks} />}
                    </div>
                    <div className="play-output">
                      <div className="no-output">
                        <span className="no-output-icon">
                          <ShieldCheck size={20} />
                        </span>
                        <strong>Nothing was signed</strong>
                        <p>This dry run only decoded the 402 and ran the firewall. Use “Pay” when you want to settle for real.</p>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void handlePay()} disabled={paying}>
                          <Play size={13} /> Continue to payment
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {!paying && !result && !preflight && !clientError && (
              <div className="play-empty">
                <div className="play-empty-orbit" aria-hidden="true">
                  <span />
                  <i />
                </div>
                <div>
                  <span className="eyebrow">Ready when you are</span>
                  <h3>What happens when you press pay</h3>
                  <p>
                    Orbit requests the endpoint, reads the x402 or MPP challenge, checks your policy, signs only if everything passes, then settles on
                    Stellar. The trace and receipt will appear here.
                  </p>
                  <div className="empty-flow">
                    <span>402 challenge</span>
                    <ArrowRight size={13} />
                    <span>policy check</span>
                    <ArrowRight size={13} />
                    <span>sign &amp; settle</span>
                    <ArrowRight size={13} />
                    <span>receipt</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
