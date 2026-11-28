import "server-only";
import { sql } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";

/**
 * A Date as a bound parameter in raw SQL. Always use this instead of interpolating a
 * Date directly: one of the two drivers refuses Date objects in raw queries.
 */
export function at(date: Date): SQL {
  return sql`${date.toISOString()}::timestamptz`;
}

/** Selects a timestamp column as epoch milliseconds, which both drivers return as a number. */
export function epochMs(column: AnyColumn | SQL): SQL<number | null> {
  return sql<number | null>`(extract(epoch from ${column}) * 1000)::float8`;
}

export function fromEpochMs(value: number | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value);
}

/** Escapes % and _ so user text can be used inside an ILIKE pattern. */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}
