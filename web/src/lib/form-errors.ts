/*
 * Pass as the second argument to `safeParse` for anything a user can see. Messages written
 * on a schema still win; this replaces Zod's own wording ("Invalid option: expected one
 * of..."), which only a tampered or out-of-date form produces.
 */
export const FRIENDLY_ERRORS = {
  error: () => "Something went wrong with that choice. Pick an option and try again.",
};
