"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Plus, Trash2, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Eyebrow } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { HOOK_TYPE_LABELS, HOOK_TYPES, type HookType, type Script } from "@/types/domain";
import { rewriteBlock, saveScriptDraft } from "../../actions";

type Props = { projectId: string; script: Script; readOnly: boolean };

const REWRITES = ["shorter", "punchier", "more personal"] as const;

function words(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function shortId(prefix: string): string {
  return `${prefix}${crypto.randomUUID().replace(/-/g, "").slice(0, 7)}`;
}

/** The script, editable in place. Each block can also be rewritten on request. */
export function ScriptEditor({ projectId, script, readOnly }: Props) {
  const [draft, setDraft] = useState<Script>(script);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(draft) !== JSON.stringify(script);

  const body = draft.beats.reduce((sum, beat) => sum + words(beat.text), 0) + words(draft.cta);
  const hook = Math.max(0, ...draft.hooks.map((entry) => words(entry.text)));
  const seconds = Math.round((body + hook) / 2.6);

  const save = () => {
    setError(null);
    setBusy("save");
    startTransition(async () => {
      const result = await saveScriptDraft(projectId, JSON.stringify(draft));
      if (result.error) setError(result.error);
      setBusy(null);
    });
  };

  const rewrite = (target: string, instruction: string) => {
    setError(null);
    setBusy(`${target}:${instruction}`);
    startTransition(async () => {
      const result = await rewriteBlock(projectId, target, instruction, JSON.stringify(draft));
      if (result.error) setError(result.error);
      setBusy(null);
    });
  };

  const rewriteButtons = (target: string) =>
    readOnly ? null : (
      <div className="flex flex-wrap items-center gap-1.5">
        <WandSparkles className="size-3.5 text-muted" aria-hidden />
        {REWRITES.map((instruction) => {
          const running = busy === `${target}:${instruction}`;
          return (
            <button
              key={instruction}
              type="button"
              disabled={pending}
              onClick={() => rewrite(target, instruction)}
              className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-soft capitalize transition-colors hover:border-ink hover:text-ink disabled:opacity-50"
            >
              {running ? <LoaderCircle className="size-3 animate-spin" aria-hidden /> : null}
              {instruction}
            </button>
          );
        })}
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <Eyebrow>Hooks</Eyebrow>
            <p className="mt-1 text-sm text-muted">
              Record each one as its own take. They become the hook variants in the test.
            </p>
          </div>
          <span className="font-mono text-xs text-muted">About {seconds}s spoken</span>
        </div>
        {draft.hooks.map((entry, index) => (
          <div key={entry.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={`hook-${entry.id}`} className="font-mono text-xs tracking-wide text-muted uppercase">
                Hook {index + 1}
              </label>
              <div className="flex items-center gap-2">
                <label className="sr-only" htmlFor={`hook-type-${entry.id}`}>
                  Kind of hook
                </label>
                <select
                  id={`hook-type-${entry.id}`}
                  value={entry.type}
                  disabled={readOnly}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      hooks: draft.hooks.map((item) =>
                        item.id === entry.id ? { ...item, type: event.target.value as HookType } : item,
                      ),
                    })
                  }
                  className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-ink-soft"
                >
                  {HOOK_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {HOOK_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
                {!readOnly && draft.hooks.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, hooks: draft.hooks.filter((item) => item.id !== entry.id) })}
                    className="grid size-7 place-items-center rounded-lg text-muted hover:bg-wash hover:text-coral-deep"
                    aria-label={`Remove hook ${index + 1}`}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </div>
            </div>
            <Textarea
              id={`hook-${entry.id}`}
              rows={2}
              value={entry.text}
              readOnly={readOnly}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  hooks: draft.hooks.map((item) => (item.id === entry.id ? { ...item, text: event.target.value } : item)),
                })
              }
              className="text-lg leading-snug font-medium"
            />
            {rewriteButtons(`hook:${entry.id}`)}
          </div>
        ))}
        {!readOnly && draft.hooks.length < 5 ? (
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() =>
              setDraft({ ...draft, hooks: [...draft.hooks, { id: shortId("h"), text: "", type: "bold_claim" }] })
            }
          >
            <Plus className="size-4" aria-hidden />
            Add a hook
          </Button>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <div>
          <Eyebrow>Body</Eyebrow>
          <p className="mt-1 text-sm text-muted">Each beat is one short spoken block.</p>
        </div>
        {draft.beats.map((beat, index) => (
          <div key={beat.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
            <div className="flex items-center justify-between">
              <label htmlFor={`beat-${beat.id}`} className="font-mono text-xs tracking-wide text-muted uppercase">
                Beat {index + 1}
              </label>
              {!readOnly && draft.beats.length > 1 ? (
                <button
                  type="button"
                  onClick={() => setDraft({ ...draft, beats: draft.beats.filter((item) => item.id !== beat.id) })}
                  className="grid size-7 place-items-center rounded-lg text-muted hover:bg-wash hover:text-coral-deep"
                  aria-label={`Remove beat ${index + 1}`}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>
            <Textarea
              id={`beat-${beat.id}`}
              rows={3}
              value={beat.text}
              readOnly={readOnly}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  beats: draft.beats.map((item) => (item.id === beat.id ? { ...item, text: event.target.value } : item)),
                })
              }
              className="text-[17px]"
            />
            {rewriteButtons(`beat:${beat.id}`)}
          </div>
        ))}
        {!readOnly && draft.beats.length < 8 ? (
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setDraft({ ...draft, beats: [...draft.beats, { id: shortId("b"), text: "" }] })}
          >
            <Plus className="size-4" aria-hidden />
            Add a beat
          </Button>
        ) : null}

        <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
          <label htmlFor="cta" className="font-mono text-xs tracking-wide text-muted uppercase">
            Closing line
          </label>
          <Textarea
            id="cta"
            rows={2}
            value={draft.cta}
            readOnly={readOnly}
            onChange={(event) => setDraft({ ...draft, cta: event.target.value })}
            className="text-[17px]"
          />
          {rewriteButtons("cta")}
        </div>
      </Card>

      <Card className="grid gap-5 p-5 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div>
            <Eyebrow>On-screen headlines</Eyebrow>
            <p className="mt-1 text-sm text-muted">Two or three wordings of the core claim. The test tries them.</p>
          </div>
          {[0, 1, 2].map((index) => (
            <div key={index}>
              <label htmlFor={`headline-${index}`} className="sr-only">
                Headline {index + 1}
              </label>
              <Input
                id={`headline-${index}`}
                value={draft.headlines[index] ?? ""}
                readOnly={readOnly}
                placeholder={`Headline ${index + 1}${index === 2 ? " (optional)" : ""}`}
                onChange={(event) => {
                  const headlines = [0, 1, 2].map((slot) =>
                    slot === index ? event.target.value : (draft.headlines[slot] ?? ""),
                  );
                  while (headlines.length && !headlines[headlines.length - 1]) headlines.pop();
                  setDraft({ ...draft, headlines });
                }}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <Eyebrow>Post copy</Eyebrow>
            <p className="mt-1 text-sm text-muted">A short and a long caption, tested against each other.</p>
          </div>
          <Field label="Short caption" htmlFor="caption-short">
            <Input
              id="caption-short"
              value={draft.captionShort}
              readOnly={readOnly}
              onChange={(event) => setDraft({ ...draft, captionShort: event.target.value })}
            />
          </Field>
          <Field label="Long caption" htmlFor="caption-long">
            <Textarea
              id="caption-long"
              rows={4}
              value={draft.captionLong}
              readOnly={readOnly}
              onChange={(event) => setDraft({ ...draft, captionLong: event.target.value })}
            />
          </Field>
        </div>
      </Card>

      {error ? (
        <p className="text-sm text-coral-deep" role="alert">
          {error}
        </p>
      ) : null}

      <div
        className={cn(
          "sticky bottom-20 z-20 flex items-center justify-between gap-3 rounded-2xl border border-line-strong bg-surface px-4 py-3 shadow-lift transition-all lg:bottom-6",
          dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0",
        )}
        aria-hidden={!dirty}
      >
        <p className="text-sm font-medium text-ink">Unsaved changes</p>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" disabled={pending || !dirty} onClick={() => setDraft(script)}>
            Discard
          </Button>
          <Button size="sm" disabled={pending || !dirty} onClick={save}>
            {busy === "save" ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
            Save script
          </Button>
        </div>
      </div>
    </div>
  );
}
