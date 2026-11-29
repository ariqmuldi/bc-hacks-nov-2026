"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser's print dialog. Hidden on paper via the `no-print` class on its wrapper. */
export function PrintButton() {
  return (
    <Button size="lg" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      Print poster
    </Button>
  );
}
