import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../../src/App";

function mockWorkspaceFetch() {
  return vi.fn((input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/users/me")) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "00000000-0000-0000-0000-000000000001",
            email: "operator@vultrix.local",
            full_name: "Workspace Operator",
            is_super_admin: false,
            status: "active",
            created_at: "2026-12-02T00:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }
    if (url.endsWith("/orgs")) {
      return Promise.resolve(
        new Response(
          JSON.stringify([
            {
              id: "11111111-1111-1111-1111-111111111111",
              name: "Default Workspace",
              slug: "default-workspace",
              status: "active",
              retention_days: 365,
              internal_scan_allowed: false,
              ai_enabled: false,
              max_concurrent_scans: 5,
              kill_switch_paused: false,
              created_at: "2026-12-02T00:00:00Z",
              caller_role: "org_owner",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }
    if (url.endsWith("/health/ready")) {
      return Promise.resolve(
        new Response(JSON.stringify({ status: "ready", checks: { postgres: true, redis: true } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }
    if (url.includes("/audit-logs")) {
      return Promise.resolve(
        new Response(JSON.stringify({ items: [], next_cursor: null, has_more: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }
    return Promise.resolve(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
  });
}

describe("VULTRIX Workspace Shell (No-Login Mode)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders posture shell navigation, upcoming Security group, and command palette", async () => {
    vi.stubGlobal("fetch", mockWorkspaceFetch());
    window.history.pushState({}, "", "/");
    render(<App />);

    expect(screen.getAllByText("VULTRIX").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("navigation", { name: /Primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Overview$/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Governance & Policy/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Members & RBAC/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Scoped API Keys/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Audit Log$/i })).toBeInTheDocument();

    // Product shape sidebar group disabled with "Soon"
    for (const label of ["Assets", "Scans", "Findings", "CVE Intelligence", "Reports"]) {
      const btn = screen.getByRole("button", { name: new RegExp(`${label}\\s+Soon`, "i") });
      expect(btn).toBeDisabled();
    }

    // No topbar "New Org" button duplicate
    expect(screen.queryByRole("button", { name: /New Org/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /System health status/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Account menu:/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    });

    expect(
      screen.getByText("Your organization's security posture at a glance.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add domain/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Sign in/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: /Search console/i })[0]!);
    expect(
      screen.getByRole("searchbox", { name: /Search commands, routes, and workspaces/i })
    ).toBeInTheDocument();
  });
});
