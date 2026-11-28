"use client";

import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";

export default function DashboardError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;
  return (
    <div className="rounded-2xl border border-line bg-surface">
      <EmptyState
        icon={<TriangleAlert aria-hidden="true" />}
        title="This page couldn't load"
        description={
          digest
            ? `Something went wrong on our side. If it keeps happening, mention reference ${digest}.`
            : "Something went wrong on our side. Your data is safe."
        }
        action={
          <Button variant="secondary" onClick={() => retry()}>
            Try again
          </Button>
        }
      />
    </div>
  );
}
