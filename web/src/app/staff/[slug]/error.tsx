"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function StaffError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-bad-soft text-bad">
        <TriangleAlert className="size-7" aria-hidden="true" />
      </span>
      <h1 className="text-xl font-semibold">Staff mode couldn&apos;t load</h1>
      <p className="text-sm text-muted">
        Nothing was stamped or changed. Check the connection and try again. If a customer is waiting, note their card
        code and add the stamp once this is back.
      </p>
      <Button size="lg" onClick={() => retry()}>
        Try again
      </Button>
    </main>
  );
}
