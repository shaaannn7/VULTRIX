import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Globe, ShieldAlert } from "lucide-react";
import App from "../../src/App";
import {
  Alert,
  ConfirmDialog,
  EmptyState,
  StatCard,
} from "../../src/components/ui/Primitives";

function createInteractiveWorkspaceFetch(callerRole = "org_owner", initialPaused = false) {
  let paused = initialPaused;
  const auditItems: Array<Record<string, unknown>> = [];

  return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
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
              risk_weights_json: {
                severity_cvss: 0.3,
                exploitability: 0.25,
                exposure: 0.2,
                asset_criticality: 0.15,
                confidence_age: 0.1,
              },
              max_concurrent_scans: 5,
              kill_switch_paused: paused,
              created_at: "2026-12-02T00:00:00Z",
              caller_role: callerRole,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    }

    if (url.includes("/kill-switch") && init?.method === "POST") {
      const body = JSON.parse(String(init.body ?? "{}")) as { paused: boolean };
      paused = body.paused;
      auditItems.unshift({
        id: `audit-${Date.now()}`,
        org_id: "11111111-1111-1111-1111-111111111111",
        actor_user_id: "00000000-0000-0000-0000-000000000001",
        actor_type: "user",
        action: "organizations.kill_switch.toggled",
        resource_type: "organization",
        resource_id: "11111111-1111-1111-1111-111111111111",
        ip_address: "127.0.0.1",
        outcome: "success",
        details_json: { paused },
        created_at: "2026-12-03T01:00:00Z",
      });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            id: "11111111-1111-1111-1111-111111111111",
            name: "Default Workspace",
            slug: "default-workspace",
            status: "active",
            retention_days: 365,
            internal_scan_allowed: false,
            ai_enabled: false,
            max_concurrent_scans: 5,
            kill_switch_paused: paused,
            created_at: "2026-12-02T00:00:00Z",
            caller_role: callerRole,
          }),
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
        new Response(JSON.stringify({ items: auditItems, next_cursor: null, has_more: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    }

    if (url.includes("/members")) {
      return Promise.resolve(
        new Response(
          JSON.stringify([
            {
              user_id: "00000000-0000-0000-0000-000000000001",
              email: "operator@vultrix.local",
              full_name: "Workspace Operator",
              role: callerRole,
              status: "active",
              created_at: "2026-12-02T00:00:00Z",
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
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

describe("ConfirmDialog Component", () => {
  it("enforces minimum reason length and displays audit notice before invoking onConfirm", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        tone="warning"
        title="Confirm Action"
        description="Stops active pipeline operations."
        auditNotice="This action is audit-logged."
        confirmLabel="Proceed"
        requireReason={{ label: "Reason", minLength: 10 }}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByText("This action is audit-logged.")).toBeInTheDocument();
    const confirmBtn = screen.getByRole("button", { name: "Proceed" });
    expect(confirmBtn).toBeDisabled();

    const reasonInput = screen.getByLabelText("Reason");
    fireEvent.change(reasonInput, { target: { value: "Too short" } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(reasonInput, { target: { value: "Valid maintenance freeze reason" } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    expect(onConfirm).toHaveBeenCalledWith("Valid maintenance freeze reason");
  });
});

describe("Empty States", () => {
  it("renders StatCard and EmptyState honestly without fabricated metrics", () => {
    render(
      <MemoryRouter>
        <StatCard
          label="Verified domains"
          icon={Globe}
          emptyMessage="No data yet. Verify a domain to start."
        />
        <EmptyState
          icon={ShieldAlert}
          title="No top risks yet"
          description="Verify a domain and run discovery first."
        />
      </MemoryRouter>
    );

    expect(screen.getByText("Verified domains")).toBeInTheDocument();
    expect(screen.getByText("No data yet. Verify a domain to start.")).toBeInTheDocument();
    expect(screen.getByText("No top risks yet")).toBeInTheDocument();
    expect(screen.getByText("Verify a domain and run discovery first.")).toBeInTheDocument();
  });

  it("renders error Alert with Try again recovery action", () => {
    const onRetry = vi.fn();
    render(
      <Alert tone="error" onRetry={onRetry}>
        Unable to load workspace metrics.
      </Alert>
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load workspace metrics.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Kill-Switch Flow & RBAC Gating", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("requires a reason, shows persistent paused banner with metadata, and supports audited resume", async () => {
    vi.stubGlobal("fetch", createInteractiveWorkspaceFetch("org_owner", false));
    window.history.pushState({}, "", "/");
    render(<App />);

    await waitFor(() => {
      expect(screen.getAllByText("Scanning: Active").length).toBeGreaterThanOrEqual(2);
    });

    fireEvent.click(screen.getByRole("button", { name: /Engage Kill Switch/i }));

    expect(
      screen.getByText("All running scans stop and no new scans start until resumed.")
    ).toBeInTheDocument();
    expect(
      screen.getByText("This action is recorded in the organization audit log.")
    ).toBeInTheDocument();

    const pauseConfirm = screen.getByRole("button", { name: "Pause Scanning" });
    expect(pauseConfirm).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Reason for pause/i), {
      target: { value: "Incident triage window activated by secops" },
    });
    expect(pauseConfirm).toBeEnabled();
    fireEvent.click(pauseConfirm);

    await waitFor(() => {
      expect(screen.getByText(/All scanning is paused for Default Workspace/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Incident triage window activated by secops")).toBeInTheDocument();
    expect(screen.getAllByText("Scanning: Paused").length).toBeGreaterThanOrEqual(2);

    // Resume flow via persistent banner button
    const resumeButtons = screen.getAllByRole("button", { name: /Resume scanning/i });
    fireEvent.click(resumeButtons[0]!);

    const resumeConfirm = screen.getByRole("button", { name: "Resume Scanning" });
    expect(resumeConfirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Reason for resume/i), {
      target: { value: "Incident resolved and change window closed" },
    });
    fireEvent.click(resumeConfirm);

    await waitFor(() => {
      expect(screen.queryByText(/All scanning is paused for/i)).not.toBeInTheDocument();
    });
    expect(screen.getAllByText("Scanning: Active").length).toBeGreaterThanOrEqual(2);
  });

  it("disables kill-switch control with explanatory tooltip for unauthorized roles", async () => {
    vi.stubGlobal("fetch", createInteractiveWorkspaceFetch("viewer", false));
    window.history.pushState({}, "", "/");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Engage Kill Switch/i })).toBeInTheDocument();
    });

    const btn = screen.getByRole("button", { name: /Engage Kill Switch/i });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    fireEvent.focus(btn);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      /Only org_owner or security_admin roles can pause or resume/i
    );
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Demo Mode Presentation Workflow", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it("toggles simulated security posture, unlocks Findings inspector, and exits cleanly to Live Mode", async () => {
    vi.stubGlobal("fetch", createInteractiveWorkspaceFetch("org_owner", false));
    window.history.pushState({}, "", "/");
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^Overview$/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Demo Mode/i }));

    expect(screen.getByText(/Demo Mode active/i)).toBeInTheDocument();
    expect(
      screen.getByText("Container Runtime Path Traversal Leakage on Edge Portal")
    ).toBeInTheDocument();

    // Security nav items become clickable links
    expect(screen.getByRole("link", { name: /Findings\s+Demo/i })).toBeInTheDocument();

    // Open explainable risk breakdown modal
    fireEvent.click(screen.getAllByRole("button", { name: /^Inspect$/i })[0]!);
    expect(screen.getByText(/Deterministic Score Breakdown/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close modal/i }));

    // Open Presenter Walkthrough Guide
    fireEvent.click(screen.getByRole("button", { name: /Walkthrough Guide/i }));
    expect(screen.getByText("VULTRIX Presenter Walkthrough")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close modal/i }));

    // Exit back to Live Mode
    fireEvent.click(screen.getByRole("button", { name: /Exit Demo/i }));
    expect(screen.queryByText(/Demo Mode active/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("No data yet. Verify a domain to start.").length).toBeGreaterThanOrEqual(
      4
    );
  });
});
