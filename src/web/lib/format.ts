import { atomicToDecimal, formatAtomic, formatFixed } from "../../core/units";

export { formatAtomic, formatFixed };

export function amount(atomic: string | undefined, decimals = 7, maxFractionDigits = 4): string {
  return formatFixed(atomic, decimals, Math.max(2, maxFractionDigits), 2);
}

export function money(atomic: string | undefined, decimals = 7): string {
  return `$${formatFixed(atomic, decimals, 2, 2)}`;
}

export function usdc(atomic: string | undefined, decimals = 7, maxFractionDigits = 2): string {
  return `${formatFixed(atomic, decimals, Math.max(2, maxFractionDigits), 2)} USDC`;
}

export function displayAmount(atomic: string | undefined, decimals = 7, maxFractionDigits = 4): string {
  return formatFixed(atomic, decimals, maxFractionDigits, 2);
}

export function percent(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function clampPercent(used: number, limit: number): number {
  if (!limit || limit <= 0) return 0;
  return Math.min(100, Math.max(0, (used / limit) * 100));
}

export function ratio(atomicUsed: string | undefined, atomicLimit: string | undefined): number {
  const used = Number((atomicUsed ?? "0").replace(/^0+(?=\d)/, "") || "0");
  const limit = Number((atomicLimit ?? "0").replace(/^0+(?=\d)/, "") || "0");
  return limit > 0 ? Math.min(1, used / limit) : 0;
}

export function short(value: string | undefined, head = 6, tail = 4): string {
  if (!value) return "—";
  return value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;
}

export function relativeTime(iso: string | undefined): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  if (!Number.isFinite(diff)) return "—";
  if (diff < 10_000) return "just now";
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function clockTime(iso: string | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function dateTime(iso: string | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function utcReset(): string {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const hours = Math.max(0, Math.floor((next - now.getTime()) / 3_600_000));
  const minutes = Math.max(0, Math.floor(((next - now.getTime()) % 3_600_000) / 60_000));
  return `${hours}h ${minutes}m`;
}

export function explorerTx(networkId: string, hash: string | undefined): string | undefined {
  if (!hash) return undefined;
  const network = networkId === "stellar:pubnet" ? "public" : "testnet";
  return `https://stellar.expert/explorer/${network}/tx/${hash}`;
}

export function explorerAccount(networkId: string, address: string | undefined): string | undefined {
  if (!address) return undefined;
  const network = networkId === "stellar:pubnet" ? "public" : "testnet";
  return `https://stellar.expert/explorer/${network}/account/${address}`;
}

export function decimal(value: string): string {
  return formatAtomic(value, 7, 4);
}

export function atomicFromHumanInput(value: string, decimals = 7): string {
  return atomicToDecimal(value, decimals);
}

/** Show an amount suitable for an editable input: at least 2 decimals, no grouping. */
export function inputAmount(atomic: string | undefined, decimals = 7): string {
  if (atomic === undefined) return "";
  const decimal = atomicToDecimal(atomic, decimals);
  const [whole, fraction = ""] = decimal.split(".");
  if (fraction.length >= 2) return `${whole}.${fraction}`;
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

/** Always show two decimals for catalog prices. */
export function price(atomic: string | undefined, decimals = 7): string {
  return formatFixed(atomic, decimals, 2);
}
