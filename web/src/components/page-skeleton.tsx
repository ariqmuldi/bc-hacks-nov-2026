import { Skeleton } from "@/components/ui/misc";

type Props = { cards?: number; tall?: boolean };

/** The placeholder a page shows while its data loads. */
export function PageSkeleton({ cards = 3, tall }: Props) {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-11 w-80 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: cards }, (_unused, index) => (
          <Skeleton key={index} className={tall ? "h-72" : "h-44"} />
        ))}
      </div>
    </div>
  );
}
