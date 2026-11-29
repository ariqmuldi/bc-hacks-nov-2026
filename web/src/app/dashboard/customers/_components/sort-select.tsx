"use client";

import type { ComponentProps } from "react";
import { Select } from "@/components/ui/field";

/** Applies the new sort as soon as it's picked. The form's button still works without scripts. */
export function SortSelect(props: ComponentProps<typeof Select>) {
  return <Select {...props} onChange={(event) => event.currentTarget.form?.requestSubmit()} />;
}
