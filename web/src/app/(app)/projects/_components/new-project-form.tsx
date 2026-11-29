"use client";

import { useActionState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { FORMAT_LABELS, REEL_FORMATS } from "@/types/domain";
import { createOwnProject, type FormState } from "../actions";

const INITIAL: FormState = {};

export function NewProjectForm() {
  const [state, action] = useActionState(createOwnProject, INITIAL);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="What's the video?" htmlFor="title">
        <Input id="title" name="title" required maxLength={120} placeholder="The 7 days after launch matter more than launch day" />
      </Field>
      <Field label="Your angle" htmlFor="angle" hint="One or two sentences. The script is written from this and your profile.">
        <Textarea id="angle" name="angle" rows={3} maxLength={400} placeholder="What you want to say, and who it is for." />
      </Field>
      <Field label="Format" htmlFor="format">
        <Select id="format" name="format" defaultValue="talking_head">
          {REEL_FORMATS.map((format) => (
            <option key={format} value={format}>
              {FORMAT_LABELS[format]}
            </option>
          ))}
        </Select>
      </Field>
      {state.error ? (
        <p className="text-sm text-coral-deep" role="alert">
          {state.error}
        </p>
      ) : null}
      <SubmitButton pendingLabel="Starting…">Write the script</SubmitButton>
    </form>
  );
}
