import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEMO_FINDINGS, type DemoFinding } from "../lib/demoData";

const DEMO_STORAGE_KEY = "vultrix_demo_mode";

interface DemoPausedMeta {
  reason: string;
  actorLabel: string;
  timestamp: string;
}

interface DemoContextValue {
  demoMode: boolean;
  setDemoMode: (enabled: boolean) => void;
  toggleDemoMode: () => void;
  demoPaused: boolean;
  demoPausedMeta: DemoPausedMeta | null;
  toggleDemoPaused: (paused: boolean, reason: string, actorLabel?: string) => void;
  walkthroughOpen: boolean;
  setWalkthroughOpen: (open: boolean) => void;
  inspectedFinding: DemoFinding | null;
  setInspectedFinding: (finding: DemoFinding | null) => void;
  findings: DemoFinding[];
  resetDemo: () => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

function resolveInitialDemoMode(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramVal = params.get("demo");
    if (paramVal === "1" || paramVal === "true") {
      sessionStorage.setItem(DEMO_STORAGE_KEY, "true");
      return true;
    }
    if (paramVal === "0" || paramVal === "false") {
      sessionStorage.removeItem(DEMO_STORAGE_KEY);
      return false;
    }
    return sessionStorage.getItem(DEMO_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/** Provides isolated, session-only Demo Mode state for stakeholder walkthroughs. */
export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [demoMode, setDemoModeState] = useState<boolean>(resolveInitialDemoMode);
  const [demoPaused, setDemoPaused] = useState(false);
  const [demoPausedMeta, setDemoPausedMeta] = useState<DemoPausedMeta | null>(null);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [inspectedFinding, setInspectedFinding] = useState<DemoFinding | null>(null);

  const setDemoMode = useCallback((enabled: boolean) => {
    setDemoModeState(enabled);
    try {
      if (enabled) {
        sessionStorage.setItem(DEMO_STORAGE_KEY, "true");
      } else {
        sessionStorage.removeItem(DEMO_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors in private browsing.
    }
    if (!enabled) {
      setWalkthroughOpen(false);
      setInspectedFinding(null);
    }
  }, []);

  const toggleDemoMode = useCallback(() => {
    setDemoMode(!demoMode);
  }, [demoMode, setDemoMode]);

  const toggleDemoPaused = useCallback(
    (paused: boolean, reason: string, actorLabel = "Workspace Operator") => {
      setDemoPaused(paused);
      if (paused) {
        setDemoPausedMeta({
          reason,
          actorLabel,
          timestamp: new Date().toISOString(),
        });
      } else {
        setDemoPausedMeta(null);
      }
    },
    []
  );

  const resetDemo = useCallback(() => {
    setDemoPaused(false);
    setDemoPausedMeta(null);
    setInspectedFinding(null);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("demo")) {
      const nextUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, "", nextUrl);
    }
  }, []);

  return (
    <DemoContext.Provider
      value={{
        demoMode,
        setDemoMode,
        toggleDemoMode,
        demoPaused,
        demoPausedMeta,
        toggleDemoPaused,
        walkthroughOpen,
        setWalkthroughOpen,
        inspectedFinding,
        setInspectedFinding,
        findings: DEMO_FINDINGS,
        resetDemo,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
}

/** Access Demo Mode state and simulated presentation actions. */
export function useDemoMode(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error("useDemoMode must be used within DemoProvider");
  }
  return ctx;
}
