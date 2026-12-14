import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchState } from "./api";
import type { ConsoleState } from "../../core/types";

type OrbitContextValue = {
  state: ConsoleState | null;
  loading: boolean;
  error: string | null;
  refreshing: boolean;
  lastUpdated: number | null;
  refresh: (quiet?: boolean) => Promise<void>;
};

const OrbitContext = createContext<OrbitContextValue | null>(null);

export function OrbitProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ConsoleState | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const inFlight = useRef(false);

  const refresh = useCallback(async (quiet = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    if (!quiet) setRefreshing(true);
    try {
      const next = await fetchState();
      setState(next);
      setError(null);
      setLastUpdated(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach the Orbit API.");
    } finally {
      inFlight.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh(true);
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const value = useMemo<OrbitContextValue>(
    () => ({ state, loading, error, refreshing, lastUpdated, refresh }),
    [state, loading, error, refreshing, lastUpdated, refresh],
  );

  return <OrbitContext.Provider value={value}>{children}</OrbitContext.Provider>;
}

export function useOrbit(): OrbitContextValue {
  const value = useContext(OrbitContext);
  if (!value) throw new Error("useOrbit must be used inside OrbitProvider");
  return value;
}
