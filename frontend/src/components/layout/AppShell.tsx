import React, { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useQuery } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Boxes,
  Building2,
  Check,
  ChevronRight,
  ChevronsUpDown,
  FileSearch,
  FileText,
  KeyRound,
  LogOut,
  Menu,
  MonitorCheck,
  Moon,
  Play,
  Plus,
  Presentation,
  Radar,
  RotateCcw,
  ScanSearch,
  Search,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  User,
  Users,
  X,
} from "lucide-react";
import {
  apiRequest,
  ApiError,
  fetchReadiness,
  type ApiKey,
  type Member,
  type PaginatedAuditLogs,
} from "../../api/client";
import { useDemoMode } from "../../app/DemoContext";
import { useWorkspace } from "../../app/WorkspaceContext";
import { cn } from "../../lib/cn";
import { DEMO_WORKSPACE_LABEL } from "../../lib/demoData";
import { resolvePausedBannerInfo } from "../../lib/killSwitch";
import { DemoWalkthroughModal } from "../demo/DemoWalkthroughModal";
import { FindingInspectorModal } from "../demo/FindingInspectorModal";
import { KillSwitchButton, KillSwitchDialog } from "../governance/KillSwitchDialog";
import {
  Alert,
  Button,
  EmptyState,
  Input,
  Modal,
  ScanStateBadge,
  SkeletonRows,
  StatusBadge,
} from "../ui/Primitives";
import { CommandPalette } from "./CommandPalette";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Overview",
  "/security/assets": "Assets",
  "/security/scans": "Scans",
  "/security/findings": "Findings",
  "/security/cve-intel": "CVE Intelligence",
  "/security/reports": "Reports",
  "/settings/governance": "Governance & Policy",
  "/settings/members": "Members & RBAC",
  "/settings/api-keys": "Scoped API Keys",
  "/settings/audit-logs": "Audit Log",
};

const UPCOMING_SECURITY_ITEMS: Array<{
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { label: "Assets", to: "/security/assets", icon: Boxes },
  { label: "Scans", to: "/security/scans", icon: Radar },
  { label: "Findings", to: "/security/findings", icon: ShieldAlert },
  { label: "CVE Intelligence", to: "/security/cve-intel", icon: Sparkles },
  { label: "Reports", to: "/security/reports", icon: FileText },
];

function VultrixMark() {
  return (
    <svg viewBox="0 0 36 36" className="size-9 shrink-0" aria-hidden="true" fill="none">
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="6"
        className="fill-surface-inset stroke-edge-strong"
        strokeWidth="1.25"
      />
      <path
        d="M18 6.5L27.5 10.75V18.1C27.5 23.95 23.45 28.4 18 29.9C12.55 28.4 8.5 23.95 8.5 18.1V10.75L18 6.5Z"
        className="stroke-accent"
        strokeWidth="1.75"
      />
      <path
        d="M14.2 14.5L18 22.5L21.8 14.5"
        className="stroke-ink"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="18" cy="11.5" r="1.4" className="fill-accent" />
    </svg>
  );
}

function slugifyOrgName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Persistent workspace shell with sidebar, Demo Mode toggle, breadcrumb header, health popover, and paused banner. */
export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { operator, orgs, activeOrgId, setActiveOrgId, refreshWorkspace, loading, error } =
    useWorkspace();
  const {
    demoMode,
    toggleDemoMode,
    setDemoMode,
    demoPaused,
    demoPausedMeta,
    setWalkthroughOpen,
    resetDemo,
  } = useDemoMode();

  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [killSwitchOpen, setKillSwitchOpen] = useState(false);
  const [killSwitchError, setKillSwitchError] = useState<string | null>(null);
  const [orgName, setOrgName] = useState("");
  const [orgSlug, setOrgSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [orgError, setOrgError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const activeOrg = orgs.find((o) => o.id === activeOrgId) ?? null;
  const currentPageLabel = ROUTE_TITLES[location.pathname] ?? "Overview";

  const readinessQuery = useQuery({
    queryKey: ["health-ready"],
    queryFn: fetchReadiness,
    retry: false,
    staleTime: 15_000,
  });

  const keysQuery = useQuery({
    queryKey: ["api-keys", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<ApiKey[]>(`/orgs/${activeOrgId}/api-keys`),
    retry: false,
  });

  const membersQuery = useQuery({
    queryKey: ["members", activeOrgId],
    enabled: Boolean(activeOrgId && activeOrg?.kill_switch_paused),
    queryFn: () => apiRequest<Member[]>(`/orgs/${activeOrgId}/members`),
    retry: false,
  });

  const pauseAuditQuery = useQuery({
    queryKey: ["audit-logs", activeOrgId, "pause-banner"],
    enabled: Boolean(activeOrgId && activeOrg?.kill_switch_paused),
    queryFn: () => apiRequest<PaginatedAuditLogs>(`/orgs/${activeOrgId}/audit-logs?limit=15`),
    retry: false,
  });

  const activeKeyCount = keysQuery.data?.filter((k) => !k.revoked_at).length ?? 0;
  const infraHealthy = Boolean(
    readinessQuery.data?.checks.postgres && readinessQuery.data?.checks.redis
  );
  const effectivePaused = demoMode ? demoPaused : Boolean(activeOrg?.kill_switch_paused);

  const toggleTheme = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
  };

  const resetCreateModal = (open: boolean) => {
    setCreateOrgOpen(open);
    if (!open) {
      setOrgError(null);
      setSlugTouched(false);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrgError(null);
    setCreating(true);
    try {
      const created = await apiRequest<{ id: string }>("/orgs", {
        method: "POST",
        body: JSON.stringify({ name: orgName.trim(), slug: orgSlug.trim() }),
      });
      await refreshWorkspace();
      setActiveOrgId(created.id);
      setOrgName("");
      setOrgSlug("");
      setSlugTouched(false);
      setCreateOrgOpen(false);
    } catch (err) {
      setOrgError(err instanceof ApiError ? err.message : "Failed to create organization.");
    } finally {
      setCreating(false);
    }
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    cn(
      "flex h-10 items-center justify-between gap-2.5 rounded-md border px-3 text-sm transition-[border-color] duration-150 ease-out",
      isActive
        ? "border-accent-border bg-accent-soft font-semibold text-accent-text"
        : "border-transparent text-ink-muted hover:border-edge hover:bg-surface hover:text-ink"
    );

  const orgSwitcher = (
    <div>
      <p className="mb-1.5 font-mono-tech text-xs font-semibold uppercase tracking-wide text-ink-subtle">
        Workspace
      </p>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md border border-edge-strong bg-surface px-3 py-2 text-left transition-[border-color] duration-150 hover:border-accent cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0 flex-1">
              <Building2 className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
              <span className="min-w-0 flex-1 block">
                <span className="sr-only">Active organization: </span>
                <span className="block truncate text-sm font-semibold text-ink">
                  {demoMode ? DEMO_WORKSPACE_LABEL : activeOrg ? activeOrg.name : "No organization"}
                </span>
                <span className="block truncate font-mono-tech text-xs text-ink-subtle">
                  {demoMode ? "northstar-demo" : activeOrg ? activeOrg.slug : "Unbound"}
                </span>
              </span>
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-ink-subtle" aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={6}
            className="vtx-popover z-50 w-[248px] rounded-lg p-1.5"
          >
            <div className="px-2.5 py-1 font-mono-tech text-xs uppercase tracking-wide text-ink-subtle">
              Organizations ({orgs.length})
            </div>
            {orgs.map((o) => {
              const selected = !demoMode && o.id === activeOrgId;
              return (
                <DropdownMenu.Item
                  key={o.id}
                  onSelect={() => {
                    setDemoMode(false);
                    setActiveOrgId(o.id);
                    setMobileMenuOpen(false);
                  }}
                  className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-sm outline-none hover:bg-surface focus:bg-surface"
                >
                  <div className="min-w-0">
                    <span className="block truncate font-medium text-ink">{o.name}</span>
                    <span className="block font-mono-tech text-xs text-ink-subtle">
                      {o.caller_role}
                    </span>
                  </div>
                  {selected && (
                    <Check className="size-4 shrink-0 text-accent-text" aria-hidden="true" />
                  )}
                </DropdownMenu.Item>
              );
            })}
            <DropdownMenu.Separator className="my-1.5 h-px bg-edge" />
            <DropdownMenu.Item
              onSelect={() => {
                setMobileMenuOpen(false);
                resetCreateModal(true);
              }}
              className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-accent-text outline-none hover:bg-accent-soft focus:bg-accent-soft"
            >
              <Plus className="size-4" aria-hidden="true" />
              Create organization
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );

  const navLinks = (onClickItem?: () => void) => (
    <div className="space-y-5">
      <div className="space-y-1">
        <p className="px-3 pb-1 font-mono-tech text-xs font-semibold uppercase tracking-wide text-ink-subtle">
          Operations
        </p>
        <NavLink to="/" end className={navClass} onClick={onClickItem}>
          <span className="flex items-center gap-2.5 min-w-0">
            <Activity className="size-4 shrink-0" aria-hidden="true" />
            <span>Overview</span>
          </span>
        </NavLink>
        <NavLink to="/settings/governance" className={navClass} onClick={onClickItem}>
          <span className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
            <span>Governance &amp; Policy</span>
          </span>
        </NavLink>
      </div>

      <div className="space-y-1">
        <p className="px-3 pb-1 font-mono-tech text-xs font-semibold uppercase tracking-wide text-ink-subtle">
          Security
        </p>
        {UPCOMING_SECURITY_ITEMS.map(({ label, to, icon: Icon }) =>
          demoMode ? (
            <NavLink key={label} to={to} className={navClass} onClick={onClickItem}>
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </span>
              <StatusBadge tone="info">Demo</StatusBadge>
            </NavLink>
          ) : (
            <button
              key={label}
              type="button"
              disabled
              className="flex h-9 w-full items-center justify-between gap-2 rounded-md px-3 text-sm text-ink-subtle opacity-75 cursor-not-allowed"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </span>
              <StatusBadge tone="neutral">Soon</StatusBadge>
            </button>
          )
        )}
      </div>

      <div className="space-y-1">
        <p className="px-3 pb-1 font-mono-tech text-xs font-semibold uppercase tracking-wide text-ink-subtle">
          Access &amp; Audit
        </p>
        <NavLink to="/settings/members" className={navClass} onClick={onClickItem}>
          <span className="flex items-center gap-2.5 min-w-0">
            <Users className="size-4 shrink-0" aria-hidden="true" />
            <span>Members &amp; RBAC</span>
          </span>
        </NavLink>
        <NavLink to="/settings/api-keys" className={navClass} onClick={onClickItem}>
          <span className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="size-4 shrink-0" aria-hidden="true" />
            <span>Scoped API Keys</span>
          </span>
        </NavLink>
        <NavLink to="/settings/audit-logs" className={navClass} onClick={onClickItem}>
          <span className="flex items-center gap-2.5 min-w-0">
            <FileSearch className="size-4 shrink-0" aria-hidden="true" />
            <span>Audit Log</span>
          </span>
        </NavLink>
      </div>
    </div>
  );

  const operatorMenu = (
    <div className="border-t border-edge p-3 bg-surface-inset">
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2.5 rounded-md border border-transparent px-2 py-2 text-left hover:border-edge hover:bg-surface cursor-pointer"
          >
            <span className="sr-only">Account menu: </span>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-edge-strong bg-surface text-accent-text">
                <User className="size-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">
                  {operator?.full_name ?? "Workspace Operator"}
                </p>
                <p className="truncate font-mono-tech text-xs text-ink-subtle">
                  {operator?.email ?? "operator@vultrix.local"}
                </p>
              </div>
            </div>
            <ChevronsUpDown className="size-4 shrink-0 text-ink-subtle" aria-hidden="true" />
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            side="top"
            align="start"
            sideOffset={6}
            className="vtx-popover z-50 w-[244px] rounded-lg p-1.5"
          >
            <DropdownMenu.Item
              onSelect={() => {
                setMobileMenuOpen(false);
                navigate("/settings/governance#operator-profile");
              }}
              className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-ink outline-none hover:bg-surface focus:bg-surface"
            >
              <User className="size-4 text-ink-subtle" aria-hidden="true" />
              <span>Profile</span>
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1.5 h-px bg-edge" />
            <DropdownMenu.Item
              disabled
              className="flex min-h-9 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-ink-subtle opacity-65 outline-none"
            >
              <span className="flex items-center gap-2">
                <MonitorCheck className="size-3.5" aria-hidden="true" />
                Active sessions
              </span>
              <span className="font-mono-tech">Local</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              disabled
              className="flex min-h-9 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs text-ink-subtle opacity-65 outline-none"
            >
              <span className="flex items-center gap-2">
                <LogOut className="size-3.5" aria-hidden="true" />
                Sign out
              </span>
              <span className="font-mono-tech">Disabled</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );

  const pausedBannerInfo = demoMode
    ? demoPaused && demoPausedMeta
      ? { paused: true, ...demoPausedMeta }
      : null
    : activeOrg?.kill_switch_paused === true
      ? resolvePausedBannerInfo({
          org: activeOrg,
          auditItems: pauseAuditQuery.data?.items,
          members: membersQuery.data,
          operator,
        })
      : null;

  return (
    <div data-slot="app-shell" className="min-h-dvh bg-canvas text-ink flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3.5 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-ink"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-[272px] lg:sticky lg:top-0 lg:h-dvh shrink-0 border-e border-edge bg-rail flex-col">
        <div className="p-5 border-b border-edge space-y-4">
          <div className="flex items-center gap-3 min-w-0">
            <VultrixMark />
            <div className="min-w-0">
              <span className="block text-base font-semibold leading-none tracking-tight text-ink">
                VULTRIX
              </span>
              <p className="mt-1 font-mono-tech text-xs text-ink-subtle truncate">
                Vulnerability Discovery
              </p>
            </div>
          </div>
          {orgSwitcher}
        </div>

        <nav aria-label="Primary navigation" className="flex-1 p-4 overflow-y-auto">
          {navLinks()}
        </nav>

        {operatorMenu}
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 border-b border-edge bg-rail/95 backdrop-blur-xs px-4 sm:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden flex size-10 shrink-0 items-center justify-center rounded-md border border-edge-strong bg-surface text-ink-muted hover:text-ink cursor-pointer"
            >
              <Menu className="size-4" aria-hidden="true" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0 text-sm">
              <span className="hidden sm:inline truncate max-w-48 text-ink-subtle font-medium">
                {demoMode ? DEMO_WORKSPACE_LABEL : activeOrg ? activeOrg.name : "VULTRIX"}
              </span>
              <ChevronRight
                className="hidden sm:inline size-3.5 shrink-0 text-ink-subtle"
                aria-hidden="true"
              />
              <span className="truncate font-semibold text-ink">{currentPageLabel}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden md:flex h-10 w-52 items-center justify-between gap-2 rounded-md border border-edge-strong bg-surface px-2.5 text-xs text-ink-subtle transition-[border-color] duration-150 hover:border-accent hover:text-ink cursor-pointer"
            >
              <span className="flex items-center gap-1.5 truncate">
                <Search className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Search console...</span>
              </span>
              <kbd className="rounded border border-edge bg-surface-inset px-1.5 py-0.5 font-mono-tech text-xs text-ink-muted">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search console"
              className="md:hidden flex size-10 items-center justify-center rounded-md border border-edge-strong bg-surface text-ink-muted hover:text-ink cursor-pointer"
            >
              <Search className="size-4" aria-hidden="true" />
            </button>

            {(activeOrg || demoMode) && (
              <div className="hidden sm:block shrink-0">
                <ScanStateBadge paused={effectivePaused} />
              </div>
            )}

            <button
              type="button"
              onClick={toggleDemoMode}
              aria-pressed={demoMode}
              className={cn(
                "flex h-10 min-w-10 items-center justify-center sm:gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-[border-color] duration-150 cursor-pointer",
                demoMode
                  ? "border-info-border bg-info-soft text-info-text"
                  : "border-edge-strong bg-surface text-ink-muted hover:border-accent hover:text-ink"
              )}
            >
              <Play className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">
                {demoMode ? "Demo: ON" : "Demo Mode"}
              </span>
            </button>

            {/* Compact System Health Popover */}
            <DropdownMenu.Root>
              <DropdownMenu.Trigger asChild>
                <button
                  type="button"
                  aria-label="System health status"
                  className="flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-md border border-edge-strong bg-surface px-2.5 text-xs font-medium text-ink-muted transition-[border-color] duration-150 hover:border-accent hover:text-ink cursor-pointer"
                >
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      readinessQuery.isLoading
                        ? "bg-ink-subtle"
                        : infraHealthy
                          ? "bg-success-text"
                          : "bg-danger-text"
                    )}
                    aria-hidden="true"
                  />
                  <span className="hidden lg:inline">System health</span>
                </button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Portal>
                <DropdownMenu.Content
                  align="end"
                  sideOffset={8}
                  className="vtx-popover z-50 w-72 rounded-lg p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between border-b border-edge pb-2">
                    <span className="font-mono-tech text-xs font-semibold uppercase text-ink-muted">
                      System Health
                    </span>
                    <StatusBadge tone={infraHealthy ? "success" : "warning"}>
                      {readinessQuery.isLoading
                        ? "Checking"
                        : infraHealthy
                          ? "Operational"
                          : "Degraded"}
                    </StatusBadge>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between py-1">
                      <span className="flex items-center gap-2 text-ink-muted">
                        <Server className="size-3.5" aria-hidden="true" />
                        Database &amp; Isolation
                      </span>
                      <span className="font-mono-tech font-medium text-ink">
                        {readinessQuery.data?.checks.postgres ? "Connected" : "Checking"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="flex items-center gap-2 text-ink-muted">
                        <ScanSearch className="size-3.5" aria-hidden="true" />
                        Job Broker
                      </span>
                      <span className="font-mono-tech font-medium text-ink">
                        {readinessQuery.data?.checks.redis ? "Ready" : "Checking"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-1">
                      <span className="flex items-center gap-2 text-ink-muted">
                        <KeyRound className="size-3.5" aria-hidden="true" />
                        Active API Keys
                      </span>
                      <span className="font-mono-tech font-medium text-ink">{activeKeyCount}</span>
                    </div>
                  </div>
                  <div className="border-t border-edge pt-2">
                    <Link
                      to="/settings/governance#system-health"
                      className="flex items-center justify-between text-xs font-medium text-accent-text hover:underline"
                    >
                      <span>View system health details</span>
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </DropdownMenu.Content>
              </DropdownMenu.Portal>
            </DropdownMenu.Root>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              className="flex size-10 items-center justify-center rounded-md border border-edge-strong bg-surface text-ink-muted transition-[border-color] duration-150 hover:border-accent hover:text-ink cursor-pointer"
            >
              {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto space-y-6"
        >
          {demoMode && (
            <section
              role="region"
              aria-label="Demo mode notice"
              className="rounded-lg border border-info-border bg-info-soft p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <Presentation className="size-4 shrink-0 text-info-text mt-0.5 sm:mt-0" aria-hidden="true" />
                <p className="text-xs sm:text-sm text-ink">
                  <strong className="font-semibold text-info-text">Demo Mode active</strong> — Showing
                  simulated posture, assets, and findings for walkthroughs. Live backend data is
                  untouched.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setWalkthroughOpen(true)}
                >
                  <Presentation className="size-3.5" aria-hidden="true" />
                  Walkthrough Guide
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={resetDemo}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Reset Demo
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setDemoMode(false)}>
                  Exit Demo
                </Button>
              </div>
            </section>
          )}

          {pausedBannerInfo && (activeOrg || demoMode) && (
            <section
              role="status"
              aria-label="Scanning paused alert"
              className="rounded-lg border border-warn-border bg-warn-soft p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3 min-w-0">
                <AlertTriangle
                  className="mt-0.5 size-5 shrink-0 text-warn-text"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-warn-text">
                      All scanning is paused for{" "}
                      {demoMode ? DEMO_WORKSPACE_LABEL : activeOrg?.name}
                    </p>
                    <ScanStateBadge paused />
                  </div>
                  <p className="text-xs text-ink-muted">
                    Paused by <strong className="text-ink">{pausedBannerInfo.actorLabel}</strong> on{" "}
                    <span className="font-mono-tech">
                      {new Date(pausedBannerInfo.timestamp).toLocaleString()}
                    </span>
                    . Reason: <span className="text-ink">{pausedBannerInfo.reason}</span>
                  </p>
                </div>
              </div>
              <KillSwitchButton
                org={activeOrg}
                resumeLabel="Resume scanning"
                onOpenDialog={() => setKillSwitchOpen(true)}
                className="shrink-0"
              />
            </section>
          )}

          {killSwitchError && <Alert tone="error">{killSwitchError}</Alert>}
          {error && !demoMode && <Alert tone="error">{error}</Alert>}

          {loading && !demoMode ? (
            <div className="vtx-panel rounded-lg p-6 space-y-4">
              <div className="h-6 w-56 animate-pulse rounded-md bg-surface-inset" />
              <SkeletonRows rows={4} />
            </div>
          ) : !activeOrg && !demoMode ? (
            <div className="vtx-panel rounded-lg p-6">
              <EmptyState
                icon={Building2}
                title="Create your first organization"
                description="Provision an organization workspace to configure scope policies, invite teammates, and generate scoped API credentials."
                action={
                  <Button onClick={() => resetCreateModal(true)}>
                    <Plus className="size-4" aria-hidden="true" />
                    Create organization
                  </Button>
                }
              />
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      <Dialog.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim backdrop-blur-xs lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 start-0 z-50 w-72 border-e border-edge bg-rail p-4 flex flex-col gap-5 lg:hidden">
            <Dialog.Title className="sr-only">Workspace Navigation</Dialog.Title>
            <Dialog.Description className="sr-only">
              Select active workspace or navigate console pages.
            </Dialog.Description>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <VultrixMark />
                <span className="font-semibold text-ink">VULTRIX</span>
              </div>
              <Dialog.Close asChild>
                <button
                  aria-label="Close navigation menu"
                  className="flex size-10 items-center justify-center rounded-md text-ink-subtle hover:bg-surface hover:text-ink cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </Dialog.Close>
            </div>
            {orgSwitcher}
            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto">
              {navLinks(() => setMobileMenuOpen(false))}
            </nav>
            {operatorMenu}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        dark={dark}
        onToggleTheme={toggleTheme}
        onOpenCreateOrg={() => resetCreateModal(true)}
        onOpenKillSwitch={() => setKillSwitchOpen(true)}
      />

      <KillSwitchDialog
        org={activeOrg}
        open={killSwitchOpen}
        onOpenChange={setKillSwitchOpen}
        onError={setKillSwitchError}
      />

      <FindingInspectorModal />
      <DemoWalkthroughModal />

      <Modal
        open={createOrgOpen}
        onOpenChange={resetCreateModal}
        title="Create Organization"
        description="Provision an isolated workspace for domains, scans, findings, and access policies."
      >
        <form onSubmit={(e) => void handleCreateOrg(e)} className="space-y-4">
          {orgError && <Alert tone="error">{orgError}</Alert>}
          <Input
            id="org-name"
            label="Organization Name"
            placeholder="Northstar Security Ops"
            value={orgName}
            onChange={(e) => {
              const nextName = e.target.value;
              setOrgName(nextName);
              if (!slugTouched) {
                setOrgSlug(slugifyOrgName(nextName));
              }
            }}
            required
          />
          <Input
            id="org-slug"
            label="Slug"
            placeholder="northstar-sec-ops"
            hint="Lowercase letters, digits, and hyphens only."
            value={orgSlug}
            onChange={(e) => {
              setSlugTouched(true);
              setOrgSlug(e.target.value.toLowerCase());
            }}
            pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => resetCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? "Creating..." : "Create"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
