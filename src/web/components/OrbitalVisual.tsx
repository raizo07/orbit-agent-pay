import { Activity, ArrowRight, ArrowUpRight, LockKeyhole, Route, ShieldCheck, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import type { PaymentRecord } from "../../core/types";
import { formatFixed, relativeTime, short, usdc } from "../lib/format";
import { RailBadge } from "./ui";

type Props = {
  spentAtomic?: string;
  limitAtomic?: string;
  decimals?: number;
  latest?: PaymentRecord;
  networkId: string;
  ready?: boolean;
};

export function OrbitalVisual({ spentAtomic = "0", limitAtomic = "10000000", decimals = 7, latest, networkId, ready = false }: Props) {
  return (
    <div className="orbit-stage">
      <div className="orbit-grid" aria-hidden="true" />
      <svg className="orbit-lines" viewBox="0 0 620 620" aria-hidden="true">
        <defs>
          <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#d8ff62" stopOpacity="0.18" />
            <stop offset="55%" stopColor="#d8ff62" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#d8ff62" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="ringStroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#d8ff62" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#f2f0e4" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#8bdcff" stopOpacity="0.4" />
          </linearGradient>
        </defs>
        <circle cx="310" cy="310" r="280" fill="url(#coreGlow)" />
        <circle cx="310" cy="310" r="86" fill="#0a0f0b" stroke="rgba(216,255,98,.16)" />
        <circle cx="310" cy="310" r="168" className="orbit-ring-line orbit-ring-dotted" />
        <ellipse cx="310" cy="310" rx="286" ry="128" transform="rotate(-24 310 310)" className="orbit-ring-line" stroke="url(#ringStroke)" />
        <ellipse cx="310" cy="310" rx="286" ry="128" transform="rotate(34 310 310)" className="orbit-ring-line" stroke="url(#ringStroke)" />
        <ellipse cx="310" cy="310" rx="238" ry="94" transform="rotate(2 310 310)" className="orbit-ring-line orbit-ring-faint" />
        <circle cx="65" cy="207" r="3.2" fill="#d8ff62" />
        <circle cx="556" cy="216" r="4" fill="#8bdcff" />
        <circle cx="481" cy="492" r="2.8" fill="#c1a8ff" />
        <circle cx="128" cy="476" r="2.2" fill="#f2f0e4" opacity="0.5" />
        <path d="M96 438 L106 443 L98 449" fill="none" stroke="#d8ff62" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="orbit-chevron" />
      </svg>

      <div className="orbit-core">
        <span className="eyebrow">agent wallet</span>
        <div className="core-amount">
          {formatFixed(spentAtomic, decimals, 2)}
          <small> / {formatFixed(limitAtomic, decimals, 2)}</small>
        </div>
        <span className="core-unit">USDC today</span>
        <span className="core-status">
          <ShieldCheck size={12} /> guard armed
        </span>
      </div>

      <div className="orbit-chip chip-one">
        <div className="chip-top">
          <RailBadge rail="x402" />
          <span className="chip-price">$0.02</span>
        </div>
        <div className="chip-name">
          <Activity size={13} /> DEX Pulse
        </div>
        <div className="chip-meta">settles in USDC</div>
      </div>

      <div className="orbit-chip chip-two">
        <div className="chip-top">
          <RailBadge rail="mpp" />
          <span className="chip-price">$0.01</span>
        </div>
        <div className="chip-name">
          <Route size={13} /> Route Quote
        </div>
        <div className="chip-meta">direct SAC transfer</div>
      </div>

      <div className="orbit-chip chip-three chip-locked">
        <div className="chip-top">
          <RailBadge rail="x402" dim />
          <span className="chip-price">$0.10</span>
        </div>
        <div className="chip-name">
          <LockKeyhole size={13} /> Treasury Brief
        </div>
        <div className="chip-meta chip-meta-warn">above the 0.05 cap</div>
      </div>

      <div className="orbit-policy-badge">
        <ShieldCheck size={14} />
        <span>
          <strong>7 checks</strong>
          <span className="policy-badge-tail"> before every signature</span>
        </span>
      </div>

      <Link to="/app/activity" className="orbit-receipt">
        {latest ? (
          <>
            <div className="receipt-mark receipt-mark-ok">
              <Sparkles size={15} />
            </div>
            <div className="receipt-body">
              <div className="receipt-label">
                latest settlement <span>{relativeTime(latest.createdAt)}</span>
              </div>
              <div className="receipt-title">
                {latest.endpointTitle ?? "Paid call"} · {usdc(latest.amountAtomic, latest.assetDecimals ?? 7, 2)}
              </div>
              <div className="receipt-meta mono">
                <RailBadge rail={latest.rail} dim />
                <span>{short(latest.transactionHash, 6, 4)}</span>
              </div>
            </div>
            <ArrowUpRight size={16} />
          </>
        ) : (
          <>
            <div className="receipt-mark">
              <ArrowRight size={15} />
            </div>
            <div className="receipt-body">
              <div className="receipt-label">waiting for the first call</div>
              <div className="receipt-title">{ready ? "Make a real 402 payment from the playground." : "Run pnpm setup:testnet to arm the wallet."}</div>
              <div className="receipt-meta mono">{networkId}</div>
            </div>
            <ArrowUpRight size={16} />
          </>
        )}
      </Link>
    </div>
  );
}
