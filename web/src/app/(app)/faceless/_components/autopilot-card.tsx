import { Badge } from "@/components/ui/badge";
import { Card, CardBody, Eyebrow } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { plural } from "@/lib/utils";
import type { CreatorSettings } from "@/types/domain";
import { saveAutopilot } from "../actions";
import { Toggle } from "./toggle";

type Props = {
  settings: CreatorSettings["faceless"];
  madeToday: number;
};

const CAPS = [1, 2, 3, 4, 5];

export function AutopilotCard({ settings, madeToday }: Props) {
  return (
    <Card>
      <CardBody className="flex h-full flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Eyebrow>Autopilot</Eyebrow>
            <h2 className="mt-1 text-lg font-medium text-ink">A few faceless reels every day</h2>
          </div>
          <Badge tone={settings.enabled ? "dark" : "neutral"}>{settings.enabled ? "On" : "Off"}</Badge>
        </div>

        {/* Keyed on the saved values, so the controls always start from what is stored. */}
        <form
          key={`${settings.enabled}-${settings.dailyCap}-${settings.requireApproval}`}
          action={saveAutopilot}
          className="flex flex-1 flex-col gap-5"
        >
          <Toggle
            id="autopilot-enabled"
            name="enabled"
            label="Make them without being asked"
            hint="Written from the day's ideas in your voice, over a clip from your library."
            defaultChecked={settings.enabled}
          />
          <Field
            label="Daily cap"
            htmlFor="autopilot-cap"
            hint={
              <span className="font-mono text-xs">
                {madeToday} of {settings.dailyCap} made today
              </span>
            }
          >
            <Select id="autopilot-cap" name="dailyCap" defaultValue={String(settings.dailyCap)}>
              {CAPS.map((cap) => (
                <option key={cap} value={cap}>
                  {plural(cap, "reel")} a day
                </option>
              ))}
            </Select>
          </Field>
          <Toggle
            id="autopilot-approval"
            name="requireApproval"
            label="Approval required"
            hint="Nothing is posted until you approve it. Turn this off once you trust the output, and finished reels go straight to testing."
            defaultChecked={settings.requireApproval}
          />
          <div className="mt-auto flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] leading-snug text-muted">
              Faceless reels never reach your main feed without a tap, the same as filmed content.
            </p>
            <SubmitButton size="sm" className="shrink-0 self-start sm:self-auto" pendingLabel="Saving…">
              Save
            </SubmitButton>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
