import type {
  ConsoleState,
  PaymentChallenge,
  PaymentRecord,
  PaymentReceipt,
  Policy,
  PolicyCheck,
} from "../../core/types";

export type PaymentDecision = {
  allowed: boolean;
  checks: PolicyCheck[];
  reasons: string[];
};

export type PayResponse = {
  ok: boolean;
  kind: "paid" | "blocked" | "error" | "free" | string;
  error?: string;
  outcome?: {
    rail?: "x402" | "mpp";
    httpStatus: number;
    challenge?: PaymentChallenge;
    decision?: PaymentDecision;
    receipt?: PaymentReceipt;
    data?: unknown;
    steps: Array<{ id: string; label: string; status: string; detail: string; at: string }>;
    latencyMs: number;
  };
  record?: PaymentRecord;
};

export type PreflightResponse = {
  ok: boolean;
  challenge?: PaymentChallenge;
  decision?: PaymentDecision;
  message?: string;
  release?: string;
  error?: string;
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await response.text();
  let payload: any;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { error: text || `Request failed with HTTP ${response.status}` };
  }
  if (!response.ok) {
    throw new Error(payload?.error || payload?.message || `Request failed with HTTP ${response.status}`);
  }
  return payload as T;
}

export function fetchState(): Promise<ConsoleState> {
  return request<ConsoleState>("/api/state");
}

export function updatePolicy(input: {
  enabled: boolean;
  rails: Array<"x402" | "mpp">;
  limits: Record<string, { perPayment: string; daily: string }>;
}): Promise<{ ok: boolean; policy: Policy }> {
  return request("/api/policy", { method: "PUT", body: JSON.stringify(input) });
}

export function resetPolicy(): Promise<{ ok: boolean; policy: Policy }> {
  return request("/api/policy/reset", { method: "POST" });
}

export function payEndpoint(endpointId: string): Promise<PayResponse> {
  return request<PayResponse>("/api/agent/pay", { method: "POST", body: JSON.stringify({ endpointId }) });
}

export function preflightEndpoint(endpointId: string): Promise<PreflightResponse> {
  return request<PreflightResponse>("/api/agent/preflight", { method: "POST", body: JSON.stringify({ endpointId }) });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const element = document.createElement("textarea");
      element.value = text;
      element.style.position = "fixed";
      element.style.opacity = "0";
      document.body.appendChild(element);
      element.select();
      document.execCommand("copy");
      document.body.removeChild(element);
      return true;
    } catch {
      return false;
    }
  }
}
