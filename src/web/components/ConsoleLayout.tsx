import { NavLink, Outlet } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  CircleDollarSign,
  LayoutDashboard,
  LayoutGrid,
  ListTree,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { OrbitProvider, useOrbit } from "../lib/state";
import { relativeTime, short } from "../lib/format";
import { explorerAccount } from "../lib/format";
import { CopyButton, Logo } from "./ui";

const NAV = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/playground", label: "Playground", icon: Play },
  { to: "/app/endpoints", label: "Endpoints", icon: LayoutGrid },
  { to: "/app/activity", label: "Activity", icon: ListTree },
  { to: "/app/policy", label: "Policy", icon: ShieldCheck },
  { to: "/app/cli", label: "CLI", icon: Terminal },
];

function Topbar() {
  const { state, refresh, refreshing, lastUpdated } = useOrbit();
  const networkLabel = state?.networkId === "stellar:pubnet" ? "Stellar Mainnet" : "Stellar Testnet";
  const guardArmed = state?.policy.enabled;
  return (
    <div className="console-topbar">
      <div className="topbar-left">
        <span className="network-pill">
          <span className="network-dot" />
          {networkLabel}
        </span>
        <span className={`guard-pill ${guardArmed ? "guard-pill-on" : "guard-pill-off"}`}>
          <ShieldCheck size={13} />
          {guardArmed ? "Guard armed" : "Guard off"}
        </span>
      </div>
      <div className="topbar-right">
        {lastUpdated && <span className="topbar-updated">synced {relativeTime(new Date(lastUpdated).toISOString())}</span>}
        <button type="button" className="icon-btn" onClick={() => void refresh()} aria-label="Refresh data" title="Refresh data">
          <RefreshCw size={15} className={refreshing ? "spin" : ""} />
        </button>
        {state?.setup.agentAddress && (
          <span className="agent-top-chip" title={state.setup.agentAddress}>
            <span className="agent-chip-dot" />
            <span className="mono">{short(state.setup.agentAddress, 5, 4)}</span>
            <CopyButton text={state.setup.agentAddress} compact />
          </span>
        )}
      </div>
    </div>
  );
}

function Sidebar() {
  const { state } = useOrbit();
  const agent = state?.setup.agentAddress;
  const networkLabel = state?.networkId === "stellar:pubnet" ? "Mainnet" : "Testnet";
  return (
    <aside className="sidebar">
      <Logo />
      <div className="nav-wrap">
        <div className="nav-label">Console</div>
        <nav className="nav-list">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
                <Icon size={17} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>
      <div className="sidebar-footer">
        <div className="sidebar-note">
          <div className="sidebar-note-icon">
            <CircleDollarSign size={16} />
          </div>
          <div>
            <strong>Every call has a receipt.</strong>
            <p>x402 and MPP settlements land on Stellar with a hash you can open.</p>
            <a href="https://developers.stellar.org/docs/build/agentic-payments" target="_blank" rel="noreferrer">
              Agentic payments docs <ArrowUpRight size={12} />
            </a>
          </div>
        </div>
        <div className="sidebar-agent">
          <div className="sidebar-agent-head">
            <Radio size={13} />
            <span>Agent wallet</span>
            <span className="sidebar-net">{networkLabel}</span>
          </div>
          <div className="sidebar-agent-address mono">{agent ? short(agent, 10, 6) : "not configured"}</div>
          {agent && (
            <div className="sidebar-agent-links">
              <a href={explorerAccount(state?.networkId ?? "stellar:testnet", agent)} target="_blank" rel="noreferrer">
                View on Stellar Expert <ArrowUpRight size={12} />
              </a>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function LoadingScreen({ message }: { message: string }) {
  return (
    <div className="console-center">
      <div className="loader-orbit">
        <span />
      </div>
      <p>{message}</p>
    </div>
  );
}

function SetupGate() {
  const { refresh, refreshing } = useOrbit();
  return (
    <div className="setup-gate">
      <div className="setup-card">
        <div className="eyebrow">Setup required</div>
        <h1>Arm the wallet.</h1>
        <p>
          Orbit needs a funded testnet agent, a seller address and a local policy before it can sign. One command generates all three and writes them to a
          gitignored <code>.env.local</code>.
        </p>
        <div className="setup-code">
          <span className="prompt">$</span> pnpm setup:testnet
        </div>
        <ol className="setup-steps">
          <li>Generates agent, seller and CLI keys, funded by Friendbot.</li>
          <li>Opens USDC trustlines and buys a small testnet USDC float from the DEX.</li>
          <li>Creates your local CLI policy with the Orbit endpoints allowlisted.</li>
        </ol>
        <button type="button" className="btn btn-primary" onClick={() => void refresh()} disabled={refreshing}>
          <RefreshCw size={15} className={refreshing ? "spin" : ""} />
          I ran it — check again
        </button>
      </div>
    </div>
  );
}

function ReadyLayout() {
  const { state, error } = useOrbit();
  if (!state) return null;
  return (
    <div className="console-shell">
      <Sidebar />
      <div className="console-main">
        <Topbar />
        {error && (
          <div className="offline-banner">
            <AlertTriangle size={14} /> {error} — showing the last known state.
          </div>
        )}
        <main className="page">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Inner() {
  const { state, loading, error, refresh } = useOrbit();
  if (loading && !state) return <LoadingScreen message="Warming up the orbit…" />;
  if (!state && error) {
    return (
      <div className="console-center">
        <AlertTriangle size={28} />
        <p>{error}</p>
        <button type="button" className="btn btn-ghost" onClick={() => void refresh()}>
          <RefreshCw size={15} /> Retry
        </button>
      </div>
    );
  }
  if (state && !state.setup.ready) {
    return (
      <div className="console-shell setup-shell">
        <Sidebar />
        <div className="console-main">
          <Topbar />
          <SetupGate />
        </div>
      </div>
    );
  }
  return <ReadyLayout />;
}

export function ConsoleLayout() {
  return (
    <OrbitProvider>
      <Inner />
    </OrbitProvider>
  );
}
