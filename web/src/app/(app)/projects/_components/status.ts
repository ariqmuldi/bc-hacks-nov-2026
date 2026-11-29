import type { ProjectStatus } from "@/lib/db/schema";

type Tone = "neutral" | "lime" | "coral" | "sky" | "dark" | "outline";

export const PROJECT_STATUS: Record<ProjectStatus, { label: string; tone: Tone; step: number }> = {
  scripting: { label: "Writing the script", tone: "sky", step: 0 },
  filming: { label: "Ready to film", tone: "outline", step: 1 },
  editing: { label: "Rendering variants", tone: "sky", step: 2 },
  review: { label: "Variants ready to review", tone: "lime", step: 2 },
  testing: { label: "Test running", tone: "sky", step: 3 },
  decided: { label: "Winner ready to push", tone: "lime", step: 3 },
  pushed: { label: "Winner shared", tone: "dark", step: 3 },
};

export const STEPS = ["Script", "Film", "Variants", "Test"] as const;
