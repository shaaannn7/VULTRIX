import { PauseCircle, PlayCircle } from "lucide-react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError, type Organization } from "../../api/client";
import { useDemoMode } from "../../app/DemoContext";
import { useWorkspace } from "../../app/WorkspaceContext";
import {
  canToggleKillSwitch,
  toggleOrgKillSwitch,
  writeKillSwitchMeta,
} from "../../lib/killSwitch";
import { Button, ConfirmDialog, Tooltip } from "../ui/Primitives";

/**
 * Role-gated button for opening the audited Kill-Switch confirmation dialog.
 */
export function KillSwitchButton({
  org,
  onOpenDialog,
  resumeLabel = "Resume scanning",
  pauseLabel = "Engage Kill Switch",
  className,
}: {
  org: Organization | null | undefined;
  onOpenDialog: () => void;
  resumeLabel?: string;
  pauseLabel?: string;
  className?: string;
}) {
  const { demoMode, demoPaused } = useDemoMode();
  const allowed = demoMode ? true : canToggleKillSwitch(org?.caller_role);
  const paused = demoMode ? demoPaused : Boolean(org?.kill_switch_paused);

  const button = (
    <Button
      type="button"
      size="sm"
      variant={paused ? "primary" : "warning"}
      aria-disabled={!allowed || (!org && !demoMode)}
      onClick={() => {
        if (!allowed || (!org && !demoMode)) return;
        onOpenDialog();
      }}
      className={className}
    >
      {paused ? (
        <>
          <PlayCircle className="size-4" aria-hidden="true" />
          {resumeLabel}
        </>
      ) : (
        <>
          <PauseCircle className="size-4" aria-hidden="true" />
          {pauseLabel}
        </>
      )}
    </Button>
  );

  if (!allowed) {
    return (
      <Tooltip
        content="Only org_owner or security_admin roles can pause or resume workspace scanning."
        align="end"
      >
        {button}
      </Tooltip>
    );
  }

  return button;
}

/**
 * Audited confirmation dialog for pausing or resuming scanning in Live or Demo Mode.
 */
export function KillSwitchDialog({
  org,
  open,
  onOpenChange,
  onError,
}: {
  org: Organization | null | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onError?: (message: string | null) => void;
}) {
  const { operator, refreshWorkspace } = useWorkspace();
  const { demoMode, demoPaused, toggleDemoPaused } = useDemoMode();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  if (!org && !demoMode) return null;

  const currentlyPaused = demoMode ? demoPaused : Boolean(org?.kill_switch_paused);
  const nextPaused = !currentlyPaused;

  const handleConfirm = async (reason: string) => {
    setBusy(true);
    onError?.(null);
    try {
      const actorLabel = operator?.full_name || operator?.email || "Workspace Operator";
      if (demoMode) {
        toggleDemoPaused(nextPaused, reason, actorLabel);
        onOpenChange(false);
        return;
      }
      if (!org) return;
      await toggleOrgKillSwitch(org.id, nextPaused);
      writeKillSwitchMeta(org.id, {
        paused: nextPaused,
        reason,
        actorLabel,
        timestamp: new Date().toISOString(),
      });
      await refreshWorkspace();
      await qc.invalidateQueries({ queryKey: ["audit-logs", org.id] });
      onOpenChange(false);
    } catch (err) {
      onError?.(err instanceof ApiError ? err.message : "Failed to update scan pause state.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone={nextPaused ? "warning" : "primary"}
      title={nextPaused ? "Pause All Workspace Scanning" : "Resume Automated Scanning"}
      description={
        nextPaused
          ? "All running scans stop and no new scans start until resumed."
          : "Re-enables scheduled and manual scans across verified domains for this organization."
      }
      auditNotice={
        demoMode
          ? "Demo Mode: this change is simulated locally and does not alter live database state."
          : "This action is recorded in the organization audit log."
      }
      confirmLabel={nextPaused ? "Pause Scanning" : "Resume Scanning"}
      busy={busy}
      requireReason={{
        label: nextPaused ? "Reason for pause" : "Reason for resume",
        placeholder: nextPaused
          ? "e.g., Investigating egress alert during maintenance window."
          : "e.g., Maintenance window completed and safe to resume.",
        minLength: 10,
      }}
      onConfirm={(reason) => void handleConfirm(reason)}
    />
  );
}
