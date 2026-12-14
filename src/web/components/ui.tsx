import { type MouseEvent, type ReactNode } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  Route,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { PaymentStatus, Rail } from "../../core/types";
import { copyText } from "../lib/api";
import { useToast } from "../lib/toast";
import { explorerTx, short } from "../lib/format";

export function Logo({ to = "/", compact = false }: { to?: string; compact?: boolean }) {
  return (
    <Link to={to} className="brand" aria-label="Orbit home">
      <svg className="logo-mark" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="4.2" fill="currentColor" />
        <ellipse cx="20" cy="20" rx="16.5" ry="7.4" transform="rotate(-28 20 20)" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.85" />
        <circle cx="33.6" cy="11.2" r="2.1" fill="currentColor" />
      </svg>
      <span className="brand-copy">
        <span className="brand-word">ORBIT</span>
        {!compact && <span className="brand-sub">agent checkout</span>}
      </span>
    </Link>
  );
}

export function RailBadge({ rail, dim = false }: { rail?: Rail | string; dim?: boolean }) {
  if (!rail) return null;
  const normalized = rail.toLowerCase();
  return (
    <span className={`rail-badge rail-${normalized}${dim ? " rail-dim" : ""}`}>
      <span className="rail-dot" />
      {normalized === "x402" ? "x402" : normalized === "mpp" ? "MPP" : rail}
    </span>
  );
}

export function StatusBadge({ status }: { status: PaymentStatus | string }) {
  const label = status === "settled" ? "settled" : status === "blocked" ? "blocked" : status === "failed" ? "failed" : status;
  return (
    <span className={`status-badge status-${status}`}>
      <span className="status-dot" />
      {label}
    </span>
  );
}

export function CopyButton({
  text,
  label,
  className = "",
  compact = false,
}: {
  text: string;
  label?: string;
  className?: string;
  compact?: boolean;
}) {
  const { toast } = useToast();
  async function handleCopy(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const ok = await copyText(text);
    toast(ok ? "Copied to clipboard" : "Could not copy — select the text instead", ok ? "success" : "error");
  }
  return (
    <button type="button" className={`copy-btn ${compact ? "copy-btn-compact" : ""} ${className}`} onClick={handleCopy} aria-label={label ?? "Copy"}>
      <Copy size={14} />
      {label && <span>{label}</span>}
    </button>
  );
}

export function ExplorerLink({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <span>{children}</span>;
  return (
    <a className="text-link" href={href} target="_blank" rel="noreferrer">
      {children} <ExternalLink size={12} />
    </a>
  );
}

export function TxLink({ networkId, hash, display }: { networkId: string; hash?: string; display?: string }) {
  if (!hash) return <span className="faint">—</span>;
  return (
    <a className="tx-link mono" href={explorerTx(networkId, hash)} target="_blank" rel="noreferrer" title={hash}>
      {display ?? short(hash, 6, 4)}
      <ArrowUpRight size={12} />
    </a>
  );
}

export function BudgetRing({
  pct,
  size = 128,
  stroke = 10,
  tone = "lime",
  center,
  sub,
}: {
  pct: number;
  size?: number;
  stroke?: number;
  tone?: "lime" | "amber" | "red" | "sky";
  center?: ReactNode;
  sub?: ReactNode;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const safe = Math.min(100, Math.max(0, pct));
  return (
    <div className={`budget-ring budget-ring-${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - safe / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="budget-ring-value"
        />
      </svg>
      <div className="budget-ring-label">
        <strong>{center}</strong>
        {sub && <span>{sub}</span>}
      </div>
    </div>
  );
}

export function PageHead({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function EndpointGlyph({ icon, size = 18 }: { icon: string; size?: number }) {
  if (icon === "route") return <Route size={size} />;
  if (icon === "sparkles") return <Sparkles size={size} />;
  if (icon === "shield") return <ShieldCheck size={size} />;
  return <Activity size={size} />;
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-orbit" aria-hidden="true">
        <span />
      </div>
      <h3>{title}</h3>
      <p>{body}</p>
      {action}
    </div>
  );
}

export function CheckMark({ passed }: { passed: boolean }) {
  return <span className={`check-mark ${passed ? "check-pass" : "check-fail"}`}>{passed ? <Check size={13} /> : "×"}</span>;
}
