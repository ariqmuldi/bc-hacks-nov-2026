// Shape returned by form Server Actions, shared by the action and its client form.
import type { z } from "zod";

export type FormResult = {
  ok: boolean;
  message?: string;
  fields?: Record<string, string>;
  /**
   * What the user submitted, echoed back when the action didn't succeed. React resets a
   * form after its action runs, so the form uses these as defaults to keep the edits.
   */
  values?: Record<string, string>;
} | null;

/** Every text field of a submitted form, for echoing back in `values`. */
export function formValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$")) values[key] = value;
  }
  return values;
}

/** First validation message per field, keyed by the field's top-level name. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  return fields;
}
