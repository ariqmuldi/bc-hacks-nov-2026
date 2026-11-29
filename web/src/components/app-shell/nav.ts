import {
  ChartColumn,
  Clapperboard,
  Film,
  Ghost,
  Radar,
  Sun,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; mobile: boolean };

export const NAV: NavItem[] = [
  { href: "/dashboard", label: "Today", icon: Sun, mobile: true },
  { href: "/radar", label: "Radar", icon: Radar, mobile: false },
  { href: "/projects", label: "Projects", icon: Clapperboard, mobile: true },
  { href: "/faceless", label: "Faceless", icon: Ghost, mobile: true },
  { href: "/library", label: "B-roll", icon: Film, mobile: false },
  { href: "/analytics", label: "Analytics", icon: ChartColumn, mobile: true },
  { href: "/profile", label: "Profile", icon: UserRound, mobile: true },
];
