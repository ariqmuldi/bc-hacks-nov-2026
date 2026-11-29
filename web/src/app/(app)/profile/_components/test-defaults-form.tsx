import { Field, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import type { CreatorSettings, PrimaryMetric } from "@/types/domain";
import { saveTestDefaults } from "../actions";
import { ChoiceCard, ChoicePill } from "./choice";

const METRICS: Array<{ value: PrimaryMetric; label: string }> = [
  { value: "score", label: "Score" },
  { value: "views", label: "Views" },
  { value: "shares", label: "Shares" },
  { value: "saves", label: "Saves" },
];

type Props = { settings: CreatorSettings };

/** The defaults a new test starts with. Each test can still be changed on its own page. */
export function TestDefaultsForm({ settings }: Props) {
  return (
    <form action={saveTestDefaults} className="flex flex-col gap-6">
      <fieldset className="flex min-w-0 flex-col">
        <legend className="text-sm font-medium text-ink">Winning metric</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {METRICS.map((metric) => (
            <ChoicePill
              key={metric.value}
              type="radio"
              name="primaryMetric"
              value={metric.value}
              defaultChecked={settings.primaryMetric === metric.value}
            >
              {metric.label}
            </ChoicePill>
          ))}
        </div>
        <p className="mt-2 text-[13px] leading-snug text-muted">
          Score weighs views and shares up and skip rate down. The others judge on that one number alone.
        </p>
      </fieldset>

      <fieldset className="flex min-w-0 flex-col">
        <legend className="text-sm font-medium text-ink">How the winner reaches your feed</legend>
        <div className="mt-2 flex flex-col gap-2">
          <ChoiceCard
            name="graduationStrategy"
            value="MANUAL"
            defaultChecked={settings.graduationStrategy === "MANUAL"}
            title="One-tap manual"
            tag="Default"
          >
            Trialcut picks the winner and you tap share in Instagram. One tap per test, and you stay in control.
          </ChoiceCard>
          <ChoiceCard
            name="graduationStrategy"
            value="SS_PERFORMANCE"
            defaultChecked={settings.graduationStrategy === "SS_PERFORMANCE"}
            title="Instagram auto-graduate"
          >
            Instagram shares any trial reel that performs well. Fully hands-off, but several variants could
            reach your followers, or not the best one.
          </ChoiceCard>
        </div>
        <p className="mt-2 text-[13px] leading-snug text-muted">
          Instagram&apos;s API can post trial reels but can&apos;t graduate one, which is why the manual route
          ends with a tap. Faceless reels always wait for your tap.
        </p>
      </fieldset>

      <Field
        label="Variants per test"
        htmlFor="default-variants"
        hint="From 3 to 15. Each new project starts with this many."
      >
        <Input
          id="default-variants"
          name="defaultVariantCount"
          type="number"
          inputMode="numeric"
          min={3}
          max={15}
          step={1}
          required
          defaultValue={settings.defaultVariantCount}
          className="max-w-28 font-mono tabular-nums"
        />
      </Field>

      <div>
        <SubmitButton pendingLabel="Saving…">Save defaults</SubmitButton>
      </div>
    </form>
  );
}
