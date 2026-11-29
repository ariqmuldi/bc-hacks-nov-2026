"use client";

import { useActionState, useState } from "react";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ReelFormat } from "@/types/domain";
import { finishProfile, type FormState } from "../actions";
import { FormatPills } from "./format-pills";

const INITIAL: FormState = { error: null };

type Props = {
  profile: {
    voice: string;
    topics: string[];
    formats: ReelFormat[];
    hookStyles: string[];
    avoidWords: string[];
  };
};

/** The generated profile, in plain words, for the creator to correct before they start. */
export function ProfileForm({ profile }: Props) {
  const [state, action] = useActionState(finishProfile, INITIAL);
  const [voice, setVoice] = useState(profile.voice);
  const [topics, setTopics] = useState(profile.topics.join("\n"));
  const [formats, setFormats] = useState<ReelFormat[]>(profile.formats);
  const [hookStyles, setHookStyles] = useState(profile.hookStyles.join("\n"));
  const [avoidWords, setAvoidWords] = useState(profile.avoidWords.join(", "));

  return (
    <form action={action} className="flex flex-col gap-6">
      <Field label="Your voice" htmlFor="voice" hint="How you sound on camera. Every script is written to match this.">
        <Textarea
          id="voice"
          name="voice"
          required
          rows={5}
          maxLength={2000}
          value={voice}
          onChange={(event) => setVoice(event.target.value)}
        />
      </Field>

      <Field label="Recurring topics" htmlFor="topics" hint="One per line. Ideas are filtered to fit these.">
        <Textarea
          id="topics"
          name="topics"
          required
          rows={Math.min(8, Math.max(4, profile.topics.length + 1))}
          value={topics}
          onChange={(event) => setTopics(event.target.value)}
        />
      </Field>

      <FormatPills legend="Formats" name="formats" value={formats} onChange={setFormats} />

      <Field
        label="Hook styles that have worked"
        htmlFor="hookStyles"
        hint="One per line, with an example if you have one. These shape the hook options in every script."
      >
        <Textarea
          id="hookStyles"
          name="hookStyles"
          rows={Math.min(8, Math.max(4, profile.hookStyles.length + 1))}
          value={hookStyles}
          onChange={(event) => setHookStyles(event.target.value)}
        />
      </Field>

      <Field label="Words to avoid" htmlFor="avoidWords" hint="Separated by commas. Scripts and captions stay away from these.">
        <Input
          id="avoidWords"
          name="avoidWords"
          value={avoidWords}
          onChange={(event) => setAvoidWords(event.target.value)}
        />
      </Field>

      {state.error ? (
        <p className="text-sm text-coral-deep" role="alert">
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <div>
          <SubmitButton variant="accent" size="lg" pendingLabel="Finishing…">
            Save and see today&apos;s ideas
          </SubmitButton>
        </div>
        <p className="text-[13px] text-muted">You can edit all of this later from your profile.</p>
      </div>
    </form>
  );
}
