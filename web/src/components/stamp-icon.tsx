import {
  Coffee,
  Donut,
  Dumbbell,
  Heart,
  Leaf,
  PawPrint,
  Scissors,
  Soup,
  Star,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { StampIcon as StampIconName } from "@/lib/db/json-types";

const ICONS: Record<StampIconName, LucideIcon> = {
  cup: Coffee,
  star: Star,
  heart: Heart,
  leaf: Leaf,
  scissors: Scissors,
  paw: PawPrint,
  bolt: Zap,
  donut: Donut,
  bowl: Soup,
  dumbbell: Dumbbell,
};

export const STAMP_ICON_LABELS: Record<StampIconName, string> = {
  cup: "Cup",
  star: "Star",
  heart: "Heart",
  leaf: "Leaf",
  scissors: "Scissors",
  paw: "Paw",
  bolt: "Bolt",
  donut: "Donut",
  bowl: "Bowl",
  dumbbell: "Dumbbell",
};

type Props = { name: StampIconName; className?: string; strokeWidth?: number };

export function StampIcon({ name, className, strokeWidth = 2 }: Props) {
  const Icon = ICONS[name] ?? Star;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
