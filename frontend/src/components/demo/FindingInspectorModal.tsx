import { ShieldCheck, Sparkles } from "lucide-react";
import { useDemoMode } from "../../app/DemoContext";
import { Modal, SeverityBadge, StatusBadge } from "../ui/Primitives";
import { cn } from "../../lib/cn";

const FACTOR_LABELS: Array<{
  key: keyof NonNullable<ReturnType<typeof useDemoMode>["inspectedFinding"]>["factors"];
  label: string;
  weight: number;
  barClass: string;
}> = [
  { key: "severity_cvss", label: "Severity (CVSS)", weight: 0.3, barClass: "bg-sev-critical-solid" },
  { key: "exploitability", label: "Exploitability", weight: 0.25, barClass: "bg-sev-high-solid" },
  { key: "exposure", label: "Internet Exposure", weight: 0.2, barClass: "bg-sev-low-solid" },
  { key: "asset_criticality", label: "Asset Criticality", weight: 0.15, barClass: "bg-accent" },
  { key: "confidence_age", label: "Confidence & Age", weight: 0.1, barClass: "bg-sev-info-solid" },
];

/**
 * Modal inspecting a simulated finding's deterministic 5-factor risk calculation and remediation.
 */
export function FindingInspectorModal() {
  const { inspectedFinding, setInspectedFinding } = useDemoMode();

  return (
    <Modal
      open={Boolean(inspectedFinding)}
      onOpenChange={(open) => {
        if (!open) setInspectedFinding(null);
      }}
      title={inspectedFinding?.title ?? "Finding details"}
      description={inspectedFinding?.asset ?? ""}
    >
      {inspectedFinding && (
        <div data-slot="finding-inspector" className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={inspectedFinding.severity} />
            <StatusBadge tone="neutral">Composite {inspectedFinding.score}/100</StatusBadge>
            {inspectedFinding.cveId && (
              <StatusBadge tone="info">{inspectedFinding.cveId}</StatusBadge>
            )}
            <StatusBadge tone="info">Demo preview</StatusBadge>
          </div>

          <p className="text-xs leading-relaxed text-ink-muted">{inspectedFinding.summary}</p>

          <div className="rounded-md border border-edge bg-surface-inset p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold text-ink">
              <span className="flex items-center gap-1.5">
                <Sparkles className="size-3.5 text-accent-text" aria-hidden="true" />
                Deterministic Score Breakdown (AI-Independent)
              </span>
              <span className="font-mono-tech text-ink-muted">Total 100%</span>
            </div>
            <div className="space-y-2">
              {FACTOR_LABELS.map((factor) => {
                const rawScore = inspectedFinding.factors[factor.key];
                const contribution = (rawScore * factor.weight).toFixed(1);
                return (
                  <div key={factor.key} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-ink">
                        <span
                          className={cn("inline-block size-2 rounded-xs", factor.barClass)}
                          aria-hidden="true"
                        />
                        {factor.label} ({Math.round(factor.weight * 100)}%)
                      </span>
                      <span className="font-mono-tech text-ink-muted">
                        {rawScore} x {factor.weight.toFixed(2)} ={" "}
                        <strong className="text-ink">+{contribution}</strong>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-surface">
                      <div
                        style={{ transform: `scaleX(${rawScore / 100})` }}
                        className={cn("h-full w-full origin-left", factor.barClass)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-md border border-success-border bg-success-soft p-3.5 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-success-text">
              <ShieldCheck className="size-4" aria-hidden="true" />
              Recommended Remediation
            </p>
            <p className="text-xs leading-relaxed text-ink">{inspectedFinding.remediation}</p>
          </div>
        </div>
      )}
    </Modal>
  );
}
