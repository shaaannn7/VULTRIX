import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, type Organization, type UserProfile } from "../api/client";

interface WorkspaceState {
  operator: UserProfile | null;
  orgs: Organization[];
  activeOrgId: string | null;
  loading: boolean;
  error: string | null;
}

interface WorkspaceContextValue extends WorkspaceState {
  setActiveOrgId: (orgId: string) => void;
  refreshWorkspace: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
const ACTIVE_ORG_STORAGE_KEY = "vultrix_active_org_id";

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WorkspaceState>({
    operator: null,
    orgs: [],
    activeOrgId: sessionStorage.getItem(ACTIVE_ORG_STORAGE_KEY),
    loading: true,
    error: null,
  });

  const refreshWorkspace = useCallback(async () => {
    try {
      const [operator, orgs] = await Promise.all([
        apiRequest<UserProfile>("/users/me"),
        apiRequest<Organization[]>("/orgs"),
      ]);
      setState((prev) => {
        const nextOrgId =
          prev.activeOrgId && orgs.some((o) => o.id === prev.activeOrgId)
            ? prev.activeOrgId
            : (orgs[0]?.id ?? null);
        if (nextOrgId) {
          sessionStorage.setItem(ACTIVE_ORG_STORAGE_KEY, nextOrgId);
        } else {
          sessionStorage.removeItem(ACTIVE_ORG_STORAGE_KEY);
        }
        return {
          operator,
          orgs,
          activeOrgId: nextOrgId,
          loading: false,
          error: null,
        };
      });
    } catch (err) {
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load VULTRIX workspace.",
      }));
    }
  }, []);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  const setActiveOrgId = (orgId: string) => {
    sessionStorage.setItem(ACTIVE_ORG_STORAGE_KEY, orgId);
    setState((prev) => ({ ...prev, activeOrgId: orgId }));
  };

  return (
    <WorkspaceContext.Provider
      value={{
        ...state,
        setActiveOrgId,
        refreshWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used within WorkspaceProvider");
  return ctx;
}
