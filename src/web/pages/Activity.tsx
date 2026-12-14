import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  ListFilter,
  LockKeyhole,
  Play,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useOrbit } from "../lib/state";
import { useToast } from "../lib/toast";
import { CheckMark, CopyButton, EmptyState, EndpointGlyph, PageHead, RailBadge, StatusBadge, TxLink } from "../components/ui";
import { dateTime, displayAmount, explorerTx, relativeTime, short } from "../lib/format";

type StatusFilter = "all" | "settled" | "blocked" | "failed";
type RailFilter = "all" | "x402" | "mpp";

export function Activity() {
  const { state } = useOrbit();
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [railFilter, setRailFilter] = useState<RailFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const payments = state?.payments ?? [];
  const filtered = useMemo(
    () =>
      payments
        .filter((payment) => (statusFilter === "all" ? true : payment.status === statusFilter))
        .filter((payment) => (railFilter === "all" ? true : payment.rail === railFilter)),
    [payments, statusFilter, railFilter],
  );

  if (!state) return null;
  const counts = {
    settled: payments.filter((payment) => payment.status === "settled").length,
    blocked: payments.filter((payment) => payment.status === "blocked").length,
    failed: payments.filter((payment) => payment.status === "failed").length,
  };

  function exportJson() {
    if (!state) return;
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), network: state.networkId, payments: filtered }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "orbit-activity.json";
    anchor.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${filtered.length} record${filtered.length === 1 ? "" : "s"}`, "success");
  }

  return (
    <>
      <PageHead
        eyebrow="Activity"
        title={
          <>
            The ledger <span className="serif">doesn't blink.</span>
          </>
        }
        description={
          <>
            Settled calls, failed attempts and policy refusals from the console agent. Every row expands into the actual firewall checks that ran before
            Orbit decided to sign — or not.
          </>
        }
        actions={
          <button type="button" className="btn btn-ghost" onClick={exportJson} disabled={filtered.length === 0}>
            <Download size={15} /> Export JSON
          </button>
        }
      />

      <div className="activity-summary">
        <div className="activity-stat">
          <span className="activity-stat-dot dot-ok" />
          <div>
            <strong>{counts.settled}</strong>
            <span>settled</span>
          </div>
        </div>
        <div className="activity-stat">
          <span className="activity-stat-dot dot-blocked" />
          <div>
            <strong>{counts.blocked}</strong>
            <span>blocked by guard</span>
          </div>
        </div>
        <div className="activity-stat">
          <span className="activity-stat-dot dot-failed" />
          <div>
            <strong>{counts.failed}</strong>
            <span>failed attempts</span>
          </div>
        </div>
        <div className="activity-note">
          <ShieldAlert size={14} /> Console agent only. The CLI keeps its own local ledger in <code>.orbit/ledger.json</code>.
        </div>
      </div>

      <div className="panel ledger-panel">
        <div className="ledger-toolbar">
          <div className="filter-tabs" role="tablist" aria-label="Filter by status">
            {(["all", "settled", "blocked", "failed"] as StatusFilter[]).map((status) => (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={statusFilter === status}
                className={`filter-tab ${statusFilter === status ? "filter-active" : ""}`}
                onClick={() => setStatusFilter(status)}
              >
                {status === "all" ? "All" : status}
                <span>{status === "all" ? payments.length : counts[status]}</span>
              </button>
            ))}
          </div>
          <div className="rail-filter">
            <ListFilter size={14} />
            {(["all", "x402", "mpp"] as RailFilter[]).map((rail) => (
              <button
                key={rail}
                type="button"
                className={`rail-filter-btn ${railFilter === rail ? "rail-filter-active" : ""}`}
                onClick={() => setRailFilter(rail)}
              >
                {rail === "all" ? "All rails" : rail === "x402" ? "x402" : "MPP"}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          payments.length === 0 ? (
            <EmptyState
              title="Nothing on the ledger yet"
              body="Your first paid call will appear here within seconds, with the rail, the amount, the policy checks and the Stellar transaction hash."
              action={
                <Link to="/app/playground" className="btn btn-primary btn-sm">
                  <Play size={14} /> Run a paid call
                </Link>
              }
            />
          ) : (
            <EmptyState
              title="No records match this filter"
              body="Try a different status or rail. The ledger keeps blocked and failed attempts on purpose — they show the firewall doing its job."
            />
          )
        ) : (
          <div className="ledger-table">
            <div className="ledger-head">
              <span>Call</span>
              <span>Rail</span>
              <span>Amount</span>
              <span>Status</span>
              <span>Settlement</span>
              <span>When</span>
              <span />
            </div>
            {filtered.map((payment) => (
              <div key={payment.id} className="ledger-entry">
                <div className="ledger-row" onClick={() => setExpanded(expanded === payment.id ? null : payment.id)}>
                  <div className="ledger-call">
                    <span className="pay-call-icon">
                      <EndpointGlyph icon={state.endpoints.find((endpoint) => endpoint.id === payment.endpointId)?.icon ?? "activity"} size={15} />
                    </span>
                    <div>
                      <strong>{payment.endpointTitle ?? "Paid call"}</strong>
                      <span className="mono">{short(payment.resourceUrl, 42, 12)}</span>
                    </div>
                  </div>
                  <div>{payment.rail ? <RailBadge rail={payment.rail} /> : <span className="faint">—</span>}</div>
                  <div className="mono ledger-amount">
                    {displayAmount(payment.amountAtomic, payment.assetDecimals ?? 7, 4)} <span className="faint">USDC</span>
                  </div>
                  <div>
                    <StatusBadge status={payment.status} />
                  </div>
                  <div>
                    {payment.transactionHash ? (
                      <TxLink networkId={state.networkId} hash={payment.transactionHash} />
                    ) : (
                      <span className="faint">{payment.status === "blocked" ? "no signature" : "—"}</span>
                    )}
                  </div>
                  <div className="ledger-time">
                    <span>{relativeTime(payment.createdAt)}</span>
                    <small>{dateTime(payment.createdAt)}</small>
                  </div>
                  <button type="button" className="ledger-expand" aria-label={expanded === payment.id ? "Hide details" : "Show details"}>
                    {expanded === payment.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>
                </div>

                {expanded === payment.id && (
                  <div className="ledger-detail">
                    <div className="ledger-detail-grid">
                      <div>
                        <div className="detail-head">
                          <span className="eyebrow">Firewall checks</span>
                          <span className="mono">
                            {payment.checks ? `${payment.checks.filter((check) => check.passed).length}/${payment.checks.length} passed` : "no checks recorded"}
                          </span>
                        </div>
                        {payment.checks && payment.checks.length > 0 ? (
                          <div className="checks-list checks-list-compact">
                            {payment.checks.map((check) => (
                              <div className={`check-row ${check.passed ? "check-row-pass" : "check-row-fail"}`} key={check.id}>
                                <CheckMark passed={check.passed} />
                                <div>
                                  <strong>{check.label}</strong>
                                  <span>{check.detail}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="detail-empty">This attempt failed before the firewall could run.</p>
                        )}
                        {payment.reasons && payment.reasons.length > 0 && (
                          <div className="reason-box">
                            <strong>
                              <LockKeyhole size={13} /> {payment.status === "blocked" ? "Refused before signing" : "Validation notes"}
                            </strong>
                            <ul>
                              {payment.reasons.map((reason) => (
                                <li key={reason}>{reason}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="detail-head">
                          <span className="eyebrow">Request &amp; receipt</span>
                          <span className="mono">{payment.latencyMs ? `${payment.latencyMs}ms` : "no round trip"}</span>
                        </div>
                        <dl className="detail-list">
                          <div>
                            <dt>Resource</dt>
                            <dd className="mono">{payment.resourceUrl}</dd>
                          </div>
                          <div>
                            <dt>Merchant</dt>
                            <dd>{payment.merchantLabel ?? "—"} <span className="mono faint">{payment.merchantHost}</span></dd>
                          </div>
                          <div>
                            <dt>Payee</dt>
                            <dd className="mono detail-payee">{payment.payTo ?? "—"} {payment.payTo && <CopyButton text={payment.payTo} compact />}</dd>
                          </div>
                          {payment.transactionHash && (
                            <div>
                              <dt>Transaction</dt>
                              <dd className="mono detail-hash">
                                {payment.transactionHash}
                                <a href={explorerTx(state.networkId, payment.transactionHash)} target="_blank" rel="noreferrer" className="text-link">
                                  open <ExternalLink size={12} />
                                </a>
                              </dd>
                            </div>
                          )}
                          {!payment.transactionHash && (
                            <div>
                              <dt>On-chain effect</dt>
                              <dd>{payment.status === "blocked" ? "None — blocked before signing." : "No confirmed transaction recorded."}</dd>
                            </div>
                          )}
                          {payment.error && (
                            <div>
                              <dt>Error</dt>
                              <dd className="detail-error">
                                <XCircle size={13} /> {payment.error}
                              </dd>
                            </div>
                          )}
                        </dl>
                        {payment.dataPreview !== undefined && (
                          <>
                            <div className="detail-head detail-head-code">
                              <span className="eyebrow">Response preview</span>
                              <span className="mono">200</span>
                            </div>
                            <pre className="code-block code-block-small">{typeof payment.dataPreview === "string" ? payment.dataPreview : JSON.stringify(payment.dataPreview, null, 2)}</pre>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="ledger-foot">
          <span>
            Showing {filtered.length} of {payments.length} console records. The agent keeps the latest 300.
          </span>
          <span className="mono">{state.networkId}</span>
        </div>
      </div>
    </>
  );
}
