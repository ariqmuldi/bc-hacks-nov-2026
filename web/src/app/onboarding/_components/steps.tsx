import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Notice } from "@/components/ui/misc";
import type { Creator } from "@/lib/db/schema";
import { reelLibrary } from "@/lib/services/analytics";
import { suggestedAnswers, suggestedCompetitors } from "@/lib/services/onboarding";
import { getProfile } from "@/lib/services/profile";
import { compact, plural } from "@/lib/utils";
import { chooseDifferentAccount, retryImport, retryProfile } from "../actions";
import { backgroundState } from "../_lib/jobs";
import { CompetitorsForm } from "./competitors-form";
import { ProfileForm } from "./profile-form";
import { QuestionsForm } from "./questions-form";
import { StepHeader } from "./step-header";
import { StuckPanel, WorkingPanel } from "./working-panel";

type StepProps = { creator: Creator };

function handleOf(creator: Creator): string {
  return creator.igUsername ? `@${creator.igUsername}` : "your account";
}

/** Step 2: the last 50 reels are imported in the background. */
export async function ImportStep({ creator }: StepProps) {
  const state = await backgroundState(creator.id, "onboarding.import");
  const simulated = creator.igMode === "simulated";
  return (
    <div className="flex flex-col gap-8">
      <StepHeader title="Importing your reels">
        We read your last 50 reels with their captions and numbers. Your profile, and the median every reel
        is scored against, are worked out from these.
      </StepHeader>
      {state.status === "working" ? (
        <WorkingPanel title={`Importing the last 50 reels from ${handleOf(creator)}`} lastError={state.lastError}>
          {simulated
            ? "This takes a few seconds for a simulated account. The page moves on by itself."
            : "This can take up to a minute, because each reel's insights are read one at a time. The page moves on by itself."}
        </WorkingPanel>
      ) : (
        <StuckPanel
          title="The import stopped before it finished"
          lastError={state.lastError}
          retry={retryImport}
          retryLabel="Try the import again"
          secondary={{ action: chooseDifferentAccount, label: "Use a different account" }}
        >
          Nothing was lost. Run it again, or go back and connect a different account.
        </StuckPanel>
      )}
    </div>
  );
}

/** Step 3: niche, audience, feeling, formats and cadence. */
export async function QuestionsStep({ creator }: StepProps) {
  const library = await reelLibrary(creator.id);
  const suggested = suggestedAnswers(creator);
  return (
    <div className="flex flex-col gap-8">
      <StepHeader title="Five short questions">
        Your reels show what you have made. These tell us who it is for and what you are going for.
      </StepHeader>

      {library.total > 0 ? (
        <Notice tone="good">
          Imported <strong>{plural(library.total, "reel")}</strong> from {handleOf(creator)}. Your median is{" "}
          <strong className="font-mono tabular-nums">{compact(library.median)}</strong> views, and every reel
          and test is scored against it.
        </Notice>
      ) : (
        <Notice tone="info">
          We didn&apos;t find any reels on {handleOf(creator)} yet. You can keep going. Your profile will be
          built from your answers until there is something to learn from.
        </Notice>
      )}

      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        {suggested ? (
          <p className="text-[13px] leading-snug text-muted">
            Filled in to match the simulated account. Change anything you like.
          </p>
        ) : null}
        <QuestionsForm suggested={suggested} />
      </Card>
    </div>
  );
}

/** Step 4: 3 to 10 competitor or inspiration accounts. */
export function CompetitorsStep({ creator }: StepProps) {
  const simulated = creator.igMode === "simulated";
  return (
    <div className="flex flex-col gap-8">
      <StepHeader title="Who do you watch?">
        Add 3 to 10 competitor or inspiration accounts. Each morning we look at what they posted and flag the
        posts running well above that account&apos;s usual views. Your ideas are built on those.
      </StepHeader>

      <CompetitorsForm suggestions={suggestedCompetitors(creator)} />

      <Notice tone="info">
        {simulated
          ? "This account is simulated, so the accounts you track get made-up posts in your niche. Any username works."
          : "Only Business and Creator accounts can be tracked. Personal, private and age-gated accounts return nothing, and you will see that next to the account afterwards."}
      </Notice>
    </div>
  );
}

/** Step 5: the generated profile, readable and editable in plain words. */
export async function ProfileStep({ creator }: StepProps) {
  // Read the job before the profile, so a job that finishes in between is never mistaken for a failure.
  const state = await backgroundState(creator.id, "profile.generate");
  const profile = await getProfile(creator.id);

  if (profile.generatedBy === null) {
    return (
      <div className="flex flex-col gap-8">
        <StepHeader title="Writing your profile">
          This is the core of the product. Every idea, script and edit is generated from it.
        </StepHeader>
        {state.status === "working" ? (
          <WorkingPanel title="Reading your reels and your answers" lastError={state.lastError}>
            We are working out how you talk, what you keep coming back to, and which kinds of hook have
            worked for you. The page moves on by itself.
          </WorkingPanel>
        ) : (
          <StuckPanel
            title="The profile wasn't written"
            lastError={state.lastError}
            retry={retryProfile}
            retryLabel="Write my profile"
          >
            Your reels and answers are saved. Start it again and it will pick up from there.
          </StuckPanel>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <StepHeader title="Your creator profile">
        Every idea, script and edit is generated from this. Change anything that is off. It keeps updating
        after onboarding: every test result and every idea you pass on is written back to it.
      </StepHeader>

      <Card className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex flex-col items-start gap-3">
          {profile.generatedBy === "claude" ? (
            <Badge tone="lime">Written by Claude from your reels</Badge>
          ) : (
            <>
              <Badge>Written from a template</Badge>
              <Notice tone="info">
                This draft was put together from your answers and your numbers, without Claude. Set
                ANTHROPIC_API_KEY on the server to get a profile written from your reels.
              </Notice>
            </>
          )}
        </div>
        <ProfileForm
          profile={{
            voice: profile.voice,
            topics: profile.topics,
            formats: profile.formats,
            hookStyles: profile.hookStyles,
            avoidWords: profile.avoidWords,
          }}
        />
      </Card>
    </div>
  );
}
