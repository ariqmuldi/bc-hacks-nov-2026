import type { Script } from "@/types/domain";

// Lookups between the shot list and the script. Safe to use in client components.

/** The words spoken for a shot, looked up from the script. */
export function lineForShot(script: Script | null, beat: string): string {
  if (!script) return "";
  if (beat === "cta") return script.cta;
  if (beat.startsWith("hook:")) return script.hooks.find((hook) => hook.id === beat.slice(5))?.text ?? "";
  return script.beats.find((entry) => entry.id === beat.slice(5))?.text ?? "";
}

export function partLabel(script: Script | null, beat: string): string {
  if (beat === "cta") return "Closing line";
  if (beat.startsWith("hook:")) {
    const index = script?.hooks.findIndex((hook) => hook.id === beat.slice(5)) ?? -1;
    return index >= 0 ? `Hook ${index + 1}` : "Hook";
  }
  const index = script?.beats.findIndex((entry) => entry.id === beat.slice(5)) ?? -1;
  return index >= 0 ? `Beat ${index + 1}` : "Beat";
}
