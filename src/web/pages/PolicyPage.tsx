import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Clock3,
  Info,
  LockKeyhole,
  Loader2,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import type { ConsoleState } from "../../core/types";
import { useOrbit } from "../lib/state";
import { useToast } from "../lib/toast";
import { resetPolicy, updatePolicy } from "../lib/api";
import { BudgetRing, CopyButton, PageHead, RailBadge } from "../components/ui";
import { clampPercent, displayAmount, inputAmount, ratio, relativeTime, short, utcReset } from "../lib/format";
import { decimalToAtomic } from "../../core/units";

type LimitForm = { perPayment: string; daily: string };

function buildLimits(state: ConsoleState): Record<string, LimitForm> {
  const result: Record<string, LimitForm> = {};
  for (const [contract, limit] of Object.entries(state.policy.assetLimits)) {
    const asset = state.assets.find((item) => item.contract === contract);
    if (!asset) continue;
    result[asset.code] = {
      perPayment: inputAmount(limit.perPayment, asset.decimals),
      daily: inputAmount(limit.daily, asset.decimals),
    };
  }
  if (!result.USDC) result.USDC = { perPayment: "0.05", daily: "1.00" };
  return result;
}

function validateLimits(limits: Record<string, LimitForm>): string | null {
  for (const [code, value] of Object.entries(limits)) {
    try {
      const per = decimalToAtomic(value.perPayment || "0", 7);
      const daily = decimalToAtomic(value.daily || "0", 7);
      if (per === "0") return `${code} per-payment cap must be greater than zero.`;
      if (daily === "0") return `${code} daily budget must be greater than zero.`;
      if (BigInt(daily) < BigInt(per)) return `${code} daily budget cannot be smaller than the per-payment cap.`;
    } catch (error) {
      return `${code}: ${error instanceof Error ? error.message : "invalid amount"}`;
    }
  }
  return null;
}

export function PolicyPage() {
  const { state, refresh } = useOrbit();
  const { toast } = useToast();
  const [enabled, setEnabled] = useState(true);
  const [rails, setRails] = useState<Array<"x402" | "mpp">>(["x402", "mpp"]);
  const [limits, setLimits] = useState<Record<string, LimitForm>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (!state) return;
    setEnabled(state.policy.enabled);
    setRails(state.policy.rails);
    setLimits(buildLimits(state));
    setDirty(false);
  }, [state?.policy.updatedAt]);

  const validation = useMemo(() => validateLimits(limits), [limits]);
  if (!state) return null;

  const usdcAsset = state.assets.find((asset) => asset.code === "USDC");
  const usdcContract = usdcAsset?.contract ?? "";
  const usdcLimit = limits.USDC ?? { perPayment: "0.05", daily: "1.00" };
  const spent = state.stats.spentToday[usdcContract] ?? "0";
  const decimals = usdcAsset?.decimals ?? 7;
  const currentDailyAtomic = state.policy.assetLimits[usdcContract]?.daily ?? "0";
  const usedPct = clampPercent(Number(spent), Number(currentDailyAtomic) || 1);
  const futureDaily = (() => {
    try {
      return decimalToAtomic(usdcLimit.daily || "0", decimals);
    } catch {
      return "0";
    }
  })();
  const futureSpentOverCap = BigInt(futureDaily) < BigInt(spent) && BigInt(spent) > 0n;
  const remaining = BigInt(currentDailyAtomic) > BigInt(spent) ? (BigInt(currentDailyAtomic) - BigInt(spent)).toString() : "0";
  const formAssets = Object.keys(limits)
    .map((code) => state.assets.find((asset) => asset.code === code))
    .filter((asset): asset is NonNullable<typeof asset> => Boolean(asset));

  function editLimit(code: string, field: keyof LimitForm, value: string) {
    setLimits((current) => ({ ...current, [code]: { ...current[code], [field]: value } }));
    setDirty(true);
  }

  function toggleRail(rail: "x402" | "mpp") {
    setRails((current) => (current.includes(rail) ? current.filter((item) => item !== rail) : [...current, rail]));
    setDirty(true);
  }

  async function save() {
    if (validation) {
      toast(validation, "error");
      return;
    }
    setSaving(true);
    try {
      await updatePolicy({ enabled, rails, limits });
      await refresh(true);
      setDirty(false);
      toast("Policy saved. New limits apply to the next call.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save policy", "error");
    } finally {
      setSaving(false);
    }
  }

  async function restoreDefaults() {
    setResetting(true);
    try {
      await resetPolicy();
      await refresh(true);
      toast("Policy restored to 0.05 per call / 1.00 per day", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not reset policy", "error");
    } finally {
      setResetting(false);
    }
  }

  function discard() {
    setEnabled(state!.policy.enabled);
    setRails(state!.policy.rails);
    setLimits(buildLimits(state!));
    setDirty(false);
  }

  return (
    <>
      <PageHead
        eyebrow="Policy"
        title={
          <>
            Say yes <span className="serif">on purpose.</span>
          </>
        }
        description={
          <>
            These are the rules Orbit enforces before a signature exists. A payment that fails any check is refused, recorded with a reason, and never
            broadcast. Budgets run on a UTC day.
          </>
        }
        actions={
          <div className={`guard-pill ${enabled ? "guard-pill-on" : "guard-pill-off"}`}>
            {enabled ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
            {enabled ? "Guard armed" : "Guard disabled"}
          </div>
        }
      />

      <div className="policy-grid">
        <div className="policy-main">
          <section className="panel policy-panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Spending guard</span>
                <h2>Arm the firewall</h2>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label="Spending guard"
                className={`toggle ${enabled ? "toggle-on" : ""}`}
                onClick={() => {
                  setEnabled((value) => !value);
                  setDirty(true);
                }}
              >
                <span />
              </button>
            </div>
            <p className="policy-lead">
              {enabled
                ? "Every 402 challenge is evaluated against the rules below. If one check fails, Orbit returns the reason and no authorization is signed."
                : "The guard is off. Every payment will be refused with “Spending guard is on” as the failing check until you re-arm it."}
            </p>
            <div className="rail-toggle-row">
              <div>
                <span className="field-label">Enabled rails</span>
                <p>Disable a rail to refuse its challenges even for allowlisted merchants.</p>
              </div>
              <div className="rail-toggles">
                {(["x402", "mpp"] as const).map((rail) => {
                  const on = rails.includes(rail);
                  return (
                    <button
                      key={rail}
                      type="button"
                      aria-pressed={on}
                      className={`rail-toggle ${on ? "rail-toggle-on" : ""}`}
                      onClick={() => toggleRail(rail)}
                    >
                      <RailBadge rail={rail} dim={!on} />
                      <span>{on ? "enabled" : "disabled"}</span>
                      {on && <Check size={13} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="panel policy-panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Budgets</span>
                <h2>Caps and daily headroom</h2>
              </div>
              <span className="panel-head-note">
                <Clock3 size={13} /> resets in {utcReset()}
              </span>
            </div>
            <div className="budget-editors">
              {formAssets.map((asset) => {
                const value = limits[asset.code] ?? { perPayment: "0", daily: "0" };
                const assetSpent = state.stats.spentToday[asset.contract] ?? "0";
                const current = state.policy.assetLimits[asset.contract];
                const pct = current ? ratio(assetSpent, current.daily) * 100 : 0;
                return (
                  <div className="budget-editor" key={asset.code}>
                    <div className="budget-editor-head">
                      <div className="asset-chip">
                        <span className="asset-chip-dot" />
                        {asset.code}
                      </div>
                      <div>
                        <strong>{asset.name}</strong>
                        <span className="mono">{short(asset.contract, 8, 6)}</span>
                      </div>
                      <div className="budget-editor-used">
                        <span className="eyebrow">used today</span>
                        <strong>
                          {displayAmount(assetSpent, asset.decimals, 4)} <small>/ {current ? displayAmount(current.daily, asset.decimals, 4) : "no budget"} {asset.code}</small>
                        </strong>
                      </div>
                    </div>
                    <div className="budget-editor-bar">
                      <span style={{ width: `${Math.min(100, pct)}%` }} />
                    </div>
                    <div className="field-row">
                      <label className="field">
                        <span className="field-label">Per-payment cap</span>
                        <div className="input-wrap">
                          <input
                            value={value.perPayment}
                            onChange={(event) => editLimit(asset.code, "perPayment", event.target.value)}
                            inputMode="decimal"
                            placeholder="0.05"
                            aria-label={`${asset.code} per-payment cap`}
                          />
                          <span className="input-suffix">{asset.code}</span>
                        </div>
                        <span className="field-hint">Any single 402 above this is refused.</span>
                      </label>
                      <label className="field">
                        <span className="field-label">Daily budget</span>
                        <div className="input-wrap">
                          <input
                            value={value.daily}
                            onChange={(event) => editLimit(asset.code, "daily", event.target.value)}
                            inputMode="decimal"
                            placeholder="1.00"
                            aria-label={`${asset.code} daily budget`}
                          />
                          <span className="input-suffix">{asset.code}</span>
                        </div>
                        <span className="field-hint">Settled spend resets at 00:00 UTC.</span>
                      </label>
                    </div>
                    {asset.code === "USDC" && futureSpentOverCap && (
                      <div className="inline-warning">
                        <ShieldAlert size={14} /> You've already spent more today than this new daily budget allows. New calls will be blocked until 00:00
                        UTC.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {validation && (
              <div className="inline-error-box">
                <ShieldAlert size={14} /> {validation}
              </div>
            )}
            <div className="policy-panel-note">
              <Info size={14} />
              <span>
                Limits are stored in atomic units keyed by the SEP-41 contract address. This console manages USDC budgets; the local CLI uses its own{" "}
                <code>.orbit/policy.json</code> and supports additional assets with <code>orbit limit</code>.
              </span>
            </div>
          </section>

          <div className="policy-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => void save()} disabled={saving || Boolean(validation) || !dirty}>
              {saving ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
              {saving ? "Saving…" : "Save policy"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={discard} disabled={!dirty || saving}>
              <Undo2 size={15} /> Discard
            </button>
            <button type="button" className="btn btn-ghost reset-btn" onClick={() => void restoreDefaults()} disabled={resetting || saving}>
              {resetting ? <Loader2 size={15} className="spin" /> : <RotateCcw size={15} />}
              Restore defaults
            </button>
            {dirty && <span className="unsaved-note"><span className="tiny-dot" /> unsaved changes</span>}
          </div>
        </div>

        <aside className="policy-side">
          <section className="panel posture-card">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Right now</span>
                <h2>Budget posture</h2>
              </div>
            </div>
            <div className="posture-ring-wrap">
              <BudgetRing pct={usedPct} size={154} stroke={11} tone={usedPct > 90 ? "red" : usedPct > 65 ? "amber" : "lime"} center={`${Math.round(usedPct)}%`} sub="used today" />
              <div className="posture-numbers">
                <span className="eyebrow">USDC · UTC day</span>
                <strong>{displayAmount(spent, decimals, 4)} <small>spent</small></strong>
                <span>{displayAmount(remaining, decimals, 4)} remaining</span>
              </div>
            </div>
            <div className="posture-foot">
              <span>Next reset</span>
              <strong>{utcReset()}</strong>
            </div>
          </section>

          <section className="panel posture-card">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Check order</span>
                <h2>What the guard asks</h2>
              </div>
            </div>
            <ol className="guard-order">
              <li><span>1</span><div><strong>Is the guard armed?</strong><small>Global kill switch.</small></div></li>
              <li><span>2</span><div><strong>Is this rail enabled?</strong><small>x402 or MPP must be allowed.</small></div></li>
              <li><span>3</span><div><strong>Do host and payee match?</strong><small>Both must be on the allowlist.</small></div></li>
              <li><span>4</span><div><strong>Does the asset have a budget?</strong><small>Unknown contracts are refused.</small></div></li>
              <li><span>5</span><div><strong>Is it under the per-call cap?</strong><small>Checked against the live 402 amount.</small></div></li>
              <li><span>6</span><div><strong>Does it fit today's headroom?</strong><small>Settled spend + this amount.</small></div></li>
              <li><span>7</span><div><strong>Does it match the catalog?</strong><small>Price, asset, rail and payee.</small></div></li>
            </ol>
          </section>

          <section className="panel posture-card merchant-panel">
            <div className="panel-head">
              <div>
                <span className="eyebrow">Allowlist</span>
                <h2>Approved merchants</h2>
              </div>
              <span className="mono">{state.policy.merchants.length}</span>
            </div>
            {state.policy.merchants.length === 0 ? (
              <div className="inline-warning">
                <LockKeyhole size={14} /> The allowlist is empty. Every payment is refused.
              </div>
            ) : (
              <div className="merchant-list">
                {state.policy.merchants.map((merchant) => (
                  <div className="merchant-card" key={merchant.id}>
                    <div className="merchant-icon">
                      <LockKeyhole size={15} />
                    </div>
                    <div>
                      <strong>{merchant.label}</strong>
                      <span className="mono merchant-host">{merchant.host}</span>
                      <span className="mono merchant-payee">{short(merchant.payTo, 8, 6)} <CopyButton text={merchant.payTo} compact /></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="merchant-note">
              <SlidersHorizontal size={14} />
              <span>
                Host and payee are matched together. This allowlist is read-only in the console; the local CLI keeps its own list and you can grow it with{" "}
                <code>orbit allow &lt;url&gt; --pay-to &lt;address&gt;</code>.
              </span>
            </div>
          </section>

          <section className="panel posture-card policy-meta">
            <span className="eyebrow">Policy revision</span>
            <strong>v{state.policy.version} · edited {relativeTime(state.policy.updatedAt)}</strong>
            <p>Changes are saved to the local Orbit store and picked up by the next payment. Stellar testnet only.</p>
            <button type="button" className="text-link" onClick={() => void refresh(true)}>
              Refresh from store <ArrowRight size={12} />
            </button>
          </section>
        </aside>
      </div>
    </>
  );
}
