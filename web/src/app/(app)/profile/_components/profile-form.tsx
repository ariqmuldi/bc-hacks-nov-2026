import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { CreatorProfile } from "@/lib/db/schema";
import { FORMAT_LABELS, REEL_FORMATS } from "@/types/domain";
import { saveProfile } from "../actions";
import { ChoicePill } from "./choice";

type Props = { profile: CreatorProfile; disabled: boolean; note: string };

/** The profile, editable in plain words. Lists are typed as text so nothing here needs JavaScript. */
export function ProfileForm({ profile, disabled, note }: Props) {
  return (
    <form action={saveProfile}>
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-5 disabled:opacity-60">
        <Field label="Voice" htmlFor="profile-voice" hint="How you talk on camera, in a few sentences. Scripts are written to sound like this.">
          <Textarea id="profile-voice" name="voice" rows={5} maxLength={2000} defaultValue={profile.voice} />
        </Field>

        <Field label="Recurring topics" htmlFor="profile-topics" hint="Separate them with commas. Ideas lean towards these.">
          <Input id="profile-topics" name="topics" defaultValue={profile.topics.join(", ")} autoComplete="off" />
        </Field>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="text-sm font-medium text-ink">Formats you like to make</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {REEL_FORMATS.map((format) => (
              <ChoicePill
                key={format}
                type="checkbox"
                name="formats"
                value={format}
                defaultChecked={profile.formats.includes(format)}
              >
                {FORMAT_LABELS[format]}
              </ChoicePill>
            ))}
          </div>
        </fieldset>

        <Field label="Hook styles that have worked" htmlFor="profile-hooks" hint="One per line, with an example if you have one.">
          <Textarea
            id="profile-hooks"
            name="hookStyles"
            rows={4}
            defaultValue={profile.hookStyles.join("\n")}
          />
        </Field>

        <Field label="Words to avoid" htmlFor="profile-avoid" hint="Separate them with commas. These are kept out of scripts and captions.">
          <Input id="profile-avoid" name="avoidWords" defaultValue={profile.avoidWords.join(", ")} autoComplete="off" />
        </Field>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-5">
          <SubmitButton pendingLabel="Saving…">Save profile</SubmitButton>
          <p className="text-[13px] text-muted">{note}</p>
        </div>
      </fieldset>
    </form>
  );
}
