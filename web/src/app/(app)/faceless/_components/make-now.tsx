import { Card, CardBody, Eyebrow } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { FACELESS_LABELS, type FacelessFormat } from "@/types/domain";
import { makeFaceless } from "../actions";

const FORMATS: Array<{ format: FacelessFormat; description: string }> = [
  {
    format: "text_over_broll",
    description: "One line or a short list on screen, like “3 things I’d tell my 18 year old self”.",
  },
  { format: "pov", description: "A single relatable line over a matching clip." },
  { format: "quote", description: "A bold statement from your own past scripts." },
];

type Props = {
  /** How many are being written right now. */
  inProgress: number;
};

export function MakeNow({ inProgress }: Props) {
  return (
    <Card>
      <CardBody className="flex h-full flex-col gap-4">
        <div>
          <Eyebrow>Make one now</Eyebrow>
          <h2 className="mt-1 text-lg font-medium text-ink">Pick a format</h2>
        </div>
        <ul className="flex flex-col divide-y divide-line">
          {FORMATS.map(({ format, description }) => (
            <li key={format} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="text-[15px] font-medium text-ink">{FACELESS_LABELS[format]}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted">{description}</p>
              </div>
              <form action={makeFaceless.bind(null, format)} className="shrink-0">
                <SubmitButton
                  variant="outline"
                  size="sm"
                  pendingLabel="Starting…"
                  disabled={inProgress >= 3}
                  aria-label={`Make a ${FACELESS_LABELS[format]} reel`}
                >
                  Make one
                </SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        <p className="mt-auto text-[13px] leading-snug text-muted">
          Each one comes with up to three wordings, which are tested against each other.
        </p>
      </CardBody>
    </Card>
  );
}
