import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Check, Copy, LockKeyhole, Play, Terminal } from "lucide-react";
import { useOrbit } from "../lib/state";
import { useToast } from "../lib/toast";
import { copyText } from "../lib/api";
import { CopyButton, EndpointGlyph, PageHead, RailBadge } from "../components/ui";
import { price as fmtPrice } from "../lib/format";

export function Endpoints() {
  const { state } = useOrbit();
  const { toast } = useToast();
  if (!state) return null;
  const usdcAsset = state.assets.find((asset) => asset.code === "USDC");
  const limit = usdcAsset ? state.policy.assetLimits[usdcAsset.contract] : undefined;

  async function copyCommand(command: string) {
    const ok = await copyText(command);
    toast(ok ? "Command copied" : "Could not copy", ok ? "success" : "error");
  }

  return (
    <>
      <PageHead
        eyebrow="Endpoint catalog"
        title={
          <>
            Paid APIs, <span className="serif">wired for agents.</span>
          </>
        }
        description={
          <>
            Three endpoints that return live Stellar data and settle in testnet USDC. Two speak x402, one speaks MPP, and one is deliberately priced above
            the default firewall.
          </>
        }
        actions={
          <Link to="/app/playground" className="btn btn-primary">
            <Play size={15} /> Open playground
          </Link>
        }
      />

      <div className="endpoint-grid">
        {state.endpoints.map((endpoint, index) => {
          const overCap = limit ? BigInt(endpoint.priceAtomic) > BigInt(limit.perPayment) : false;
          const command = `orbit pay ${endpoint.url}`;
          return (
            <article className={`endpoint-card accent-border-${endpoint.accent}`} key={endpoint.id}>
              <div className="endpoint-card-top">
                <span className={`endpoint-icon endpoint-icon-lg accent-${endpoint.accent}`}>
                  <EndpointGlyph icon={endpoint.icon} size={21} />
                </span>
                <span className="endpoint-card-index mono">0{index + 1}</span>
              </div>
              <div className="endpoint-card-title">
                <h2>{endpoint.title}</h2>
                <span className="endpoint-card-price">{fmtPrice(endpoint.priceAtomic)} <small>USDC</small></span>
              </div>
              <div className="endpoint-card-badges">
                <RailBadge rail={endpoint.rail} />
                <span className="endpoint-method">{endpoint.method}</span>
                {overCap && (
                  <span className="overcap-badge">
                    <LockKeyhole size={12} /> over default cap
                  </span>
                )}
              </div>
              <p className="endpoint-tagline">{endpoint.tagline}</p>
              <p className="endpoint-description">{endpoint.description}</p>
              <div className="endpoint-output">
                <span className="eyebrow">Returns</span>
                <span>{endpoint.outputHint}</span>
              </div>
              <div className="endpoint-url">
                <code>{endpoint.path}</code>
                <CopyButton text={endpoint.url} compact />
              </div>
              <div className="endpoint-command">
                <span className="terminal-prompt">$</span>
                <code>{command}</code>
                <button type="button" onClick={() => void copyCommand(command)} aria-label="Copy command" className="copy-btn copy-btn-compact">
                  <Copy size={14} />
                </button>
              </div>
              <div className="endpoint-card-actions">
                <Link to={`/app/playground?endpoint=${endpoint.id}`} className="btn btn-primary btn-sm">
                  <Play size={13} /> Try it in the playground
                </Link>
                <a href={endpoint.url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                  See the 402 <ArrowUpRight size={13} />
                </a>
              </div>
            </article>
          );
        })}
      </div>

      <div className="rails-info-grid">
        <article className="panel rail-info-card">
          <div className="rail-info-head">
            <span className="rail-info-icon">
              <Terminal size={18} />
            </span>
            <div>
              <RailBadge rail="x402" />
              <h3>Facilitated, sponsored, signed once</h3>
            </div>
          </div>
          <p>
            The endpoint answers 402 with a base64 <code>PAYMENT-REQUIRED</code> header. Orbit signs exactly one Soroban authorization for the token
            transfer. The facilitator verifies it, wraps fees and broadcasts. The final response carries a <code>PAYMENT-RESPONSE</code> settlement header.
          </p>
          <ul>
            <li>
              <Check size={14} /> No sequence number consumed by the payer
            </li>
            <li>
              <Check size={14} /> Testnet fees sponsored by the facilitator
            </li>
            <li>
              <Check size={14} /> One signed auth entry per call
            </li>
          </ul>
        </article>
        <article className="panel rail-info-card">
          <div className="rail-info-head">
            <span className="rail-info-icon">
              <Terminal size={18} />
            </span>
            <div>
              <RailBadge rail="mpp" />
              <h3>Direct settlement, no facilitator</h3>
            </div>
          </div>
          <p>
            The endpoint answers 402 with <code>WWW-Authenticate: Payment</code>. Orbit builds a Soroban SAC transfer, signs the transaction envelope and
            sends it back. The server verifies the transfer, broadcasts it and returns a <code>Payment-Receipt</code> header.
          </p>
          <ul>
            <li>
              <Check size={14} /> Charge intent — immediate one-time payment
            </li>
            <li>
              <Check size={14} /> Pull mode; server broadcasts
            </li>
            <li>
              <Check size={14} /> Still checked against the same local policy
            </li>
          </ul>
        </article>
      </div>

      <div className="panel catalog-note">
        <div className="catalog-note-icon">
          <LockKeyhole size={18} />
        </div>
        <div>
          <h3>The premium endpoint is a policy test, not a pricing trick.</h3>
          <p>
            Treasury Brief costs 0.10 USDC, while the default per-call cap is 0.05 USDC. Clicking it in the playground gives you a real blocked attempt
            with a full check trace and no signature. Raise the per-call cap on the Policy page if you want to let it through. Asset budgets are keyed by
            SEP-41 contract address, so the same ticker on a different contract cannot inherit this budget.
          </p>
        </div>
        <Link to="/app/policy" className="text-link">
          Open policy <ArrowRight size={13} />
        </Link>
      </div>
    </>
  );
}
