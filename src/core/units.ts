/** Exact integer helpers for Stellar's 7-decimal token amounts. */

export function decimalToAtomic(value: string, decimals: number): string {
  const raw = value.trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`"${value}" is not a positive decimal amount`);
  }
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > decimals) {
    throw new Error(`Too many decimal places (max ${decimals})`);
  }
  const padded = fraction.padEnd(decimals, "0");
  const atomic = `${whole}${padded}`.replace(/^0+(?=\d)/, "");
  return atomic.length > 0 ? atomic : "0";
}

export function atomicToDecimal(atomic: string, decimals: number): string {
  const clean = atomic.replace(/^0+(?=\d)/, "") || "0";
  if (decimals === 0) return clean;
  const padded = clean.padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals);
  const fraction = padded.slice(-decimals).replace(/0+$/, "");
  return fraction.length > 0 ? `${whole}.${fraction}` : whole;
}

/** Display an atomic amount with a fixed number of decimals, grouping thousands. */
export function formatAtomic(atomic: string | undefined, decimals = 7, maxFractionDigits = 4): string {
  if (atomic === undefined) return "—";
  const decimal = atomicToDecimal(atomic, decimals);
  const [whole, fraction = ""] = decimal.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const trimmed = fraction.slice(0, maxFractionDigits).replace(/0+$/, "");
  return trimmed.length > 0 ? `${grouped}.${trimmed}` : grouped;
}

export function atomicToNumber(atomic: string | undefined, decimals = 7): number {
  if (atomic === undefined) return 0;
  return Number(atomicToDecimal(atomic, decimals));
}

export function sumAtomic(values: string[]): string {
  return values.reduce((sum, value) => sum + BigInt(value || "0"), 0n).toString();
}

export function compareAtomic(a: string, b: string): number {
  const x = BigInt(a || "0");
  const y = BigInt(b || "0");
  return x === y ? 0 : x > y ? 1 : -1;
}

export function subtractAtomic(a: string, b: string): string {
  const result = BigInt(a || "0") - BigInt(b || "0");
  return result > 0n ? result.toString() : "0";
}

export function addAtomic(a: string, b: string): string {
  return (BigInt(a || "0") + BigInt(b || "0")).toString();
}

/** UTC day key used for rolling daily limits. */
export function utcDayKey(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 10);
}

/** Always show at least `minFractionDigits` decimals (e.g. prices as 0.10, 1.00). */
export function formatFixed(atomic: string | undefined, decimals = 7, fractionDigits = 2, minFractionDigits = fractionDigits): string {
  if (atomic === undefined) return "—";
  const decimal = atomicToDecimal(atomic, decimals);
  const [whole, fraction = ""] = decimal.split(".");
  const padded = fraction.padEnd(minFractionDigits, "0").slice(0, Math.max(fractionDigits, minFractionDigits));
  return padded.length > 0 ? `${whole}.${padded}` : whole;
}
