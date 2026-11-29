"use client";

import { useActionState, useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ProfileAnswers, ReelFormat } from "@/types/domain";
import { saveQuestions, type FormState } from "../actions";
import { FormatPills } from "./format-pills";

const CADENCES = ["Most days", "A few times a week", "About once a week", "Less than once a week"];
const INITIAL: FormState = { error: null };

type Props = {
  /** Starting answers for a simulated account. Null leaves the form blank. */
  suggested: ProfileAnswers | null;
};

/** The five short questions. Fields are controlled so a validation error doesn't wipe what was typed. */
export function QuestionsForm({ suggested }: Props) {
  const [state, action] = useActionState(saveQuestions, INITIAL);
  const [niche, setNiche] = useState(suggested?.niche ?? "");
  const [audience, setAudience] = useState(suggested?.audience ?? "");
  const [feeling, setFeeling] = useState(suggested?.feeling ?? "");
  const [formats, setFormats] = useState<ReelFormat[]>(suggested?.formats ?? []);
  const [cadence, setCadence] = useState(suggested?.cadence ?? CADENCES[0]);
  const cadences = CADENCES.includes(cadence) ? CADENCES : [cadence, ...CADENCES];

  return (
    <form action={action} className="flex flex-col gap-6">
      <Field label="1. What's your niche?" htmlFor="niche" hint="One line. What a stranger would say your account is about.">
        <Input
          id="niche"
          name="niche"
          required
          maxLength={200}
          value={niche}
          onChange={(event) => setNiche(event.target.value)}
          placeholder="Strength training for busy people"
        />
      </Field>

      <Field label="2. Who is your audience?" htmlFor="audience" hint="The one person you picture when you film.">
        <Textarea
          id="audience"
          name="audience"
          required
          rows={2}
          maxLength={300}
          value={audience}
          onChange={(event) => setAudience(event.target.value)}
          placeholder="People in their 30s with a desk job and 45 minutes, three times a week"
        />
      </Field>

      <Field label="3. What do you want them to feel?" htmlFor="feeling">
        <Input
          id="feeling"
          name="feeling"
          required
          maxLength={200}
          value={feeling}
          onChange={(event) => setFeeling(event.target.value)}
          placeholder="Capable, and a bit called out"
        />
      </Field>

      <FormatPills
        legend="4. Which formats do you like to make?"
        hint="Pick as many as you like. Ideas lean towards these."
        name="formats"
        value={formats}
        onChange={setFormats}
      />

      <Field label="5. How often do you post?" htmlFor="cadence">
        <Select id="cadence" name="cadence" value={cadence} onChange={(event) => setCadence(event.target.value)}>
          {cadences.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
      </Field>

      {state.error ? (
        <p className="text-sm text-coral-deep" role="alert">
          {state.error}
        </p>
      ) : null}

      <div>
        <SubmitButton size="lg" pendingLabel="Saving…">
          Continue
        </SubmitButton>
      </div>
    </form>
  );
}
