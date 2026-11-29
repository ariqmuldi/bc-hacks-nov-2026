import { Badge } from "@/components/ui/badge";
import { cn, multiple } from "@/lib/utils";

type Props = { value: number; className?: string };

/** A reel's views against the creator's median. Lime from 2x up, so the ones worth repeating stand out. */
export function MultipleBadge({ value, className }: Props) {
  const tone = value >= 2 ? "lime" : value >= 1 ? "neutral" : "outline";
  return (
    <Badge tone={tone} className={cn("font-mono tabular-nums", className)} title="Views divided by your median">
      {multiple(value)}
      <span className="sr-only"> your median</span>
    </Badge>
  );
}
