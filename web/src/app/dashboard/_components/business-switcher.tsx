"use client";

import { ChevronsUpDown } from "lucide-react";
import { useTransition } from "react";
import { switchBusiness } from "../actions";

type Props = { current: string; businesses: Array<{ id: string; name: string }> };

/** Lets an owner with several businesses change which one the dashboard shows. */
export function BusinessSwitcher({ current, businesses }: Props) {
  const [pending, startTransition] = useTransition();
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Switch business</span>
      <select
        value={current}
        disabled={pending}
        onChange={(event) => {
          const id = event.target.value;
          startTransition(() => switchBusiness(id));
        }}
        className="h-8 w-full cursor-pointer appearance-none rounded-lg border border-line bg-surface pr-7 pl-2.5 text-[13px] text-ink-2 hover:bg-sunken"
      >
        {businesses.map((business) => (
          <option key={business.id} value={business.id}>
            {business.name}
          </option>
        ))}
      </select>
      <ChevronsUpDown className="pointer-events-none absolute right-2 size-3.5 text-muted" aria-hidden="true" />
    </label>
  );
}
