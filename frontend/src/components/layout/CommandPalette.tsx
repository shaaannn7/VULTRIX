import React, { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Boxes,
  Building2,
  FileSearch,
  FileText,
  KeyRound,
  Moon,
  Play,
  Plus,
  Presentation,
  Radar,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Users,
} from "lucide-react";
import { useDemoMode } from "../../app/DemoContext";
import { useWorkspace } from "../../app/WorkspaceContext";
import { cn } from "../../lib/cn";
import { canToggleKillSwitch } from "../../lib/killSwitch";

interface CommandItem {
  id: string;
  group: "Navigate" | "Workspaces" | "Actions" | "Demo";
  label: string;
  keywords: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  onRun: () => Promise<void> | void;
}

/** Global `Ctrl+K` / `Cmd+K` command palette for routes, Demo Mode, workspaces, and audited actions. */
export function CommandPalette({
  open,
  onOpenChange,
  dark,
  onToggleTheme,
  onOpenCreateOrg,
  onOpenKillSwitch,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenCreateOrg: () => void;
  onOpenKillSwitch: () => void;
}) {
  const navigate = useNavigate();
  const { orgs, activeOrgId, setActiveOrgId } = useWorkspace();
  const { demoMode, demoPaused, toggleDemoMode, setWalkthroughOpen } = useDemoMode();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const activeOrg = orgs.find((o) => o.id === activeOrgId) ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: "nav-overview",
        group: "Navigate",
        label: "Overview",
        keywords: "dashboard security posture summary",
        hint: "/",
        icon: Activity,
        onRun: () => navigate("/"),
      },
      {
        id: "nav-governance",
        group: "Navigate",
        label: "Governance & Policy",
        keywords: "retention rfc1918 operator delete system health kill switch",
        hint: "/settings/governance",
        icon: SlidersHorizontal,
        onRun: () => navigate("/settings/governance"),
      },
      {
        id: "nav-members",
        group: "Navigate",
        label: "Members & RBAC",
        keywords: "invite users roles owners analysts teammates",
        hint: "/settings/members",
        icon: Users,
        onRun: () => navigate("/settings/members"),
      },
      {
        id: "nav-keys",
        group: "Navigate",
        label: "Scoped API Keys",
        keywords: "tokens credentials ci",
        hint: "/settings/api-keys",
        icon: KeyRound,
        onRun: () => navigate("/settings/api-keys"),
      },
      {
        id: "nav-audit",
        group: "Navigate",
        label: "Audit Log",
        keywords: "events activity logs ledger export",
        hint: "/settings/audit-logs",
        icon: FileSearch,
        onRun: () => navigate("/settings/audit-logs"),
      },
      {
        id: "act-demo-toggle",
        group: "Demo",
        label: demoMode ? "Exit Demo Mode (Return to Live Data)" : "Enable Demo Mode",
        keywords: "demo walkthrough simulation sample findings showcase",
        icon: Play,
        onRun: () => toggleDemoMode(),
      },
    ];

    if (demoMode) {
      base.push(
        {
          id: "demo-walkthrough",
          group: "Demo",
          label: "Open Presenter Walkthrough Guide",
          keywords: "explain guide tour talking points demo",
          icon: Presentation,
          onRun: () => setWalkthroughOpen(true),
        },
        {
          id: "demo-assets",
          group: "Navigate",
          label: "Assets & Verified Domains (Demo)",
          keywords: "domains inventory hosts assets",
          hint: "/security/assets",
          icon: Boxes,
          onRun: () => navigate("/security/assets"),
        },
        {
          id: "demo-scans",
          group: "Navigate",
          label: "Scans (Demo)",
          keywords: "discovery schedules execution runs",
          hint: "/security/scans",
          icon: Radar,
          onRun: () => navigate("/security/scans"),
        },
        {
          id: "demo-findings",
          group: "Navigate",
          label: "Findings (Demo)",
          keywords: "vulnerabilities critical risks score",
          hint: "/security/findings",
          icon: ShieldAlert,
          onRun: () => navigate("/security/findings"),
        },
        {
          id: "demo-cve",
          group: "Navigate",
          label: "CVE Intelligence (Demo)",
          keywords: "nvd kev epss cve advisories",
          hint: "/security/cve-intel",
          icon: Sparkles,
          onRun: () => navigate("/security/cve-intel"),
        },
        {
          id: "demo-reports",
          group: "Navigate",
          label: "Reports (Demo)",
          keywords: "sarif pdf compliance export",
          hint: "/security/reports",
          icon: FileText,
          onRun: () => navigate("/security/reports"),
        }
      );
    }

    base.push(
      {
        id: "act-create-org",
        group: "Actions",
        label: "Create organization",
        keywords: "new org tenant workspace provision",
        icon: Plus,
        onRun: () => onOpenCreateOrg(),
      },
      {
        id: "act-theme",
        group: "Actions",
        label: dark ? "Switch to Light Mode" : "Switch to Dark Mode",
        keywords: "theme appearance color dark light",
        icon: dark ? Sun : Moon,
        onRun: () => onToggleTheme(),
      }
    );

    if (demoMode || (activeOrg && canToggleKillSwitch(activeOrg.caller_role))) {
      const isPaused = demoMode ? demoPaused : Boolean(activeOrg?.kill_switch_paused);
      const scopeName = demoMode ? "Demo" : (activeOrg?.name ?? "Workspace");
      base.push({
        id: "act-kill-switch",
        group: "Actions",
        label: isPaused
          ? `Resume Scanning (${scopeName})`
          : `Engage Kill Switch (${scopeName})`,
        keywords: "pause stop resume scanning safety emergency kill switch",
        icon: ShieldAlert,
        onRun: () => onOpenKillSwitch(),
      });
    }

    const workspaceSwitches: CommandItem[] = orgs.map((org) => ({
      id: `org-${org.id}`,
      group: "Workspaces",
      label: `Switch to ${org.name}`,
      keywords: `${org.slug} ${org.caller_role ?? ""} workspace`,
      hint: org.id === activeOrgId ? "Active" : org.slug,
      icon: Building2,
      onRun: () => setActiveOrgId(org.id),
    }));

    return [...base, ...workspaceSwitches];
  }, [
    activeOrg,
    activeOrgId,
    dark,
    demoMode,
    demoPaused,
    navigate,
    onOpenCreateOrg,
    onOpenKillSwitch,
    onToggleTheme,
    orgs,
    setActiveOrgId,
    setWalkthroughOpen,
    toggleDemoMode,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  const runItem = async (item: CommandItem) => {
    onOpenChange(false);
    await item.onRun();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!filtered.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[selectedIndex] ?? filtered[0];
      if (target) void runItem(target);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-scrim backdrop-blur-xs" />
        <Dialog.Content
          data-slot="command-palette"
          onKeyDown={handleKeyDown}
          className="vtx-panel fixed left-1/2 top-[16vh] z-50 w-[92vw] max-w-lg -translate-x-1/2 overflow-hidden rounded-lg"
        >
          <Dialog.Title className="sr-only">Workspace Command Palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Jump to routes, toggle Demo Mode, switch workspaces, or open audited scan controls.
          </Dialog.Description>

          <div className="flex items-center gap-2.5 border-b border-edge bg-surface-inset px-4">
            <Search className="size-4 shrink-0 text-ink-subtle" aria-hidden="true" />
            <input
              autoFocus
              type="search"
              aria-label="Search commands, routes, and workspaces"
              placeholder="Jump to view, toggle demo mode, or run action..."
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              className="h-12 w-full bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none"
            />
            <kbd className="rounded border border-edge bg-surface px-1.5 py-0.5 font-mono-tech text-xs text-ink-subtle">
              ESC
            </kbd>
          </div>

          <div className="max-h-80 overflow-y-auto p-2 space-y-1">
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-ink-subtle">
                No matching commands or workspaces.
              </p>
            ) : (
              filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => void runItem(item)}
                    className={cn(
                      "flex h-10 w-full items-center justify-between gap-3 rounded-md px-3 text-left text-sm cursor-pointer",
                      active
                        ? "bg-accent-soft text-accent-text font-medium"
                        : "text-ink-muted hover:bg-surface-elevated hover:text-ink"
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      {item.hint && (
                        <span className="font-mono-tech text-xs text-ink-subtle">{item.hint}</span>
                      )}
                      <span className="font-mono-tech text-xs text-ink-subtle">{item.group}</span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
