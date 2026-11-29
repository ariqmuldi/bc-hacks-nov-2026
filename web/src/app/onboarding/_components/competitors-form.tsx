"use client";

import { useActionState, useState, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";
import { saveCompetitors, type FormState } from "../actions";
import { MAX_ACCOUNTS, MIN_ACCOUNTS, normalizeHandle } from "../_lib/handles";

const INITIAL: FormState = { error: null };

type Props = {
  /** Accounts to start the list with. Empty for a live account. */
  suggestions: string[];
};

/** Collects 3 to 10 Instagram accounts as a list of chips. */
export function CompetitorsForm({ suggestions }: Props) {
  const [state, action] = useActionState(saveCompetitors, INITIAL);
  const [handles, setHandles] = useState<string[]>(suggestions.slice(0, MAX_ACCOUNTS));
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  function add(text: string) {
    let next = handles;
    let issue: string | null = null;
    for (const piece of text.split(/[\s,]+/).filter(Boolean)) {
      const handle = normalizeHandle(piece);
      if (!handle) {
        issue = `"${piece}" isn't a valid Instagram username.`;
      } else if (next.includes(handle)) {
        issue = `@${handle} is already on the list.`;
      } else if (next.length >= MAX_ACCOUNTS) {
        issue = `${MAX_ACCOUNTS} accounts is the limit.`;
        break;
      } else {
        next = [...next, handle];
      }
    }
    setHandles(next);
    setProblem(issue);
    setDraft(issue && next === handles ? text : "");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      // Enter adds the account instead of submitting the form half-filled.
      if (draft.trim() || event.key === ",") event.preventDefault();
      if (draft.trim()) add(draft);
    } else if (event.key === "Backspace" && !draft && handles.length > 0) {
      setHandles(handles.slice(0, -1));
    }
  }

  const missing = Math.max(0, MIN_ACCOUNTS - handles.length);
  const full = handles.length >= MAX_ACCOUNTS;

  return (
    <form action={action} className="flex flex-col gap-5">
      {handles.map((handle) => (
        <input key={handle} type="hidden" name="handles" value={handle} />
      ))}

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-ink">Accounts to track</p>
          <p className="font-mono text-xs text-muted tabular-nums">
            {handles.length} of {MAX_ACCOUNTS}
          </p>
        </div>

        {handles.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {handles.map((handle) => (
              <li
                key={handle}
                className="inline-flex max-w-full items-center gap-1 rounded-full bg-wash py-1 pr-1 pl-3 text-sm font-medium text-ink"
              >
                <span className="truncate">@{handle}</span>
                <button
                  type="button"
                  onClick={() => setHandles(handles.filter((entry) => entry !== handle))}
                  className="grid size-6 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-line-strong/50 hover:text-ink"
                  aria-label={`Remove @${handle}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No accounts yet.</p>
        )}

        <div className="flex gap-2">
          <label htmlFor="draft" className="sr-only">
            Instagram username or profile link
          </label>
          <div
            className={cn(
              "flex h-11 min-w-0 flex-1 items-center rounded-xl border border-line-strong bg-surface pl-3.5 transition-colors focus-within:border-ink",
              full && "opacity-60",
            )}
          >
            <span className="text-[15px] text-muted" aria-hidden>
              @
            </span>
            <input
              id="draft"
              name="draft"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setProblem(null);
              }}
              onKeyDown={onKeyDown}
              disabled={full}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={full ? "List is full" : "username or profile link"}
              className="h-full min-w-0 flex-1 bg-transparent pr-3 pl-0.5 text-[15px] text-ink placeholder:text-muted/80 focus:outline-none"
            />
          </div>
          <Button variant="outline" className="h-11 shrink-0" onClick={() => add(draft)} disabled={full || !draft.trim()}>
            <Plus className="size-4" aria-hidden />
            Add
          </Button>
        </div>

        {problem ? (
          <p className="text-[13px] text-coral-deep" role="status">
            {problem}
          </p>
        ) : (
          <p className="text-[13px] leading-snug text-muted">
            {missing > 0
              ? `Add ${missing} more to continue. Press Enter after each one.`
              : "Press Enter after each one. You can change this list later."}
          </p>
        )}
      </div>

      {state.error ? (
        <p className="text-sm text-coral-deep" role="alert">
          {state.error}
        </p>
      ) : null}

      <div>
        <SubmitButton size="lg" pendingLabel="Saving…" disabled={missing > 0 && !draft.trim()}>
          Track these accounts
        </SubmitButton>
      </div>
    </form>
  );
}
