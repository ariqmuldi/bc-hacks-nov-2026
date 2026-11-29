import Form from "next/form";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/field";
import { FORMAT_LABELS, HOOK_TYPE_LABELS, HOOK_TYPES, REEL_FORMATS } from "@/types/domain";
import type { LibraryQuery } from "./library-params";

type Props = { query: LibraryQuery; topics: string[] };

/** Filters for the reel library. Submitting puts them in the URL, so a filtered view can be shared or reloaded. */
export function LibraryFilters({ query, topics }: Props) {
  const { filters, sort } = query;
  return (
    // The key remounts the selects when the URL changes, so "Clear" really clears them.
    <Form
      key={JSON.stringify([filters, sort])}
      action="/analytics"
      scroll={false}
      className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]"
    >
      <Field label="Format" htmlFor="filter-format">
        <Select id="filter-format" name="format" defaultValue={filters.format ?? ""}>
          <option value="">All formats</option>
          {REEL_FORMATS.map((format) => (
            <option key={format} value={format}>
              {FORMAT_LABELS[format]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Topic" htmlFor="filter-topic">
        <Select id="filter-topic" name="topic" defaultValue={filters.topic ?? ""}>
          <option value="">All topics</option>
          {topics.map((topic) => (
            <option key={topic} value={topic}>
              {topic}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Hook type" htmlFor="filter-hook">
        <Select id="filter-hook" name="hook" defaultValue={filters.hookType ?? ""}>
          <option value="">All hooks</option>
          {HOOK_TYPES.map((type) => (
            <option key={type} value={type}>
              {HOOK_TYPE_LABELS[type]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Came from a test" htmlFor="filter-source">
        <Select id="filter-source" name="source" defaultValue={filters.source ?? ""}>
          <option value="">All reels</option>
          <option value="test">From a test</option>
          <option value="feed">Not from a test</option>
        </Select>
      </Field>
      <Field label="Order" htmlFor="filter-sort" className="col-span-2 lg:col-span-1">
        <Select id="filter-sort" name="sort" defaultValue={sort}>
          <option value="new">Newest first</option>
          <option value="top">Best against median</option>
        </Select>
      </Field>
      <div className="col-span-2 flex items-center gap-2 lg:col-span-1">
        {/* The trailing ! makes the height win over the button's own size class, to match the selects. */}
        <Button type="submit" className="h-11! flex-1 lg:flex-none">
          Apply
        </Button>
        {query.active || sort !== "new" ? (
          <Link
            href="/analytics"
            scroll={false}
            className="inline-flex h-11 items-center rounded-full px-3 text-sm font-medium text-ink-soft transition-colors hover:bg-wash hover:text-ink"
          >
            Clear
          </Link>
        ) : null}
      </div>
    </Form>
  );
}
