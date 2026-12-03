import { ArrowRight, Presentation } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useDemoMode } from "../../app/DemoContext";
import { DEMO_WALKTHROUGH_STEPS } from "../../lib/demoData";
import { Button, Modal, StatusBadge } from "../ui/Primitives";

/**
 * Interactive 4-step presenter guide explaining VULTRIX posture, risk scoring, and safety controls.
 */
export function DemoWalkthroughModal() {
  const { walkthroughOpen, setWalkthroughOpen } = useDemoMode();
  const navigate = useNavigate();

  return (
    <Modal
      open={walkthroughOpen}
      onOpenChange={setWalkthroughOpen}
      title="VULTRIX Presenter Walkthrough"
      description="Follow these 4 talking points when demonstrating VULTRIX to stakeholders."
    >
      <div data-slot="demo-walkthrough" className="space-y-3">
        {DEMO_WALKTHROUGH_STEPS.map((item) => (
          <div
            key={item.step}
            className="rounded-md border border-edge bg-surface-inset p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">{item.title}</p>
              <StatusBadge tone="info" icon={Presentation}>
                Step {item.step}/4
              </StatusBadge>
            </div>
            <p className="text-xs leading-relaxed text-ink-muted">{item.narration}</p>
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono-tech text-xs text-accent-text">{item.highlight}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  navigate(item.route);
                  setWalkthroughOpen(false);
                }}
              >
                Open view
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
