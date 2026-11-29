import {
  ChartColumn,
  Gift,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MonitorSmartphone,
  Nfc,
  Palette,
  ScanLine,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { logout } from "@/app/(auth)/actions";
import { Logo } from "@/components/logo";
import { Badge } from "@/components/ui/card";
import { requireBusiness } from "@/lib/auth/dal";
import { businessPhoto } from "./business-photo";
import { BusinessSwitcher } from "./business-switcher";
import { NavGroup } from "./nav-group";
import { NavLink } from "./nav-link";

const STATUS: Record<string, { label: string; tone: "good" | "warn" | "neutral" }> = {
  live: { label: "Live", tone: "good" },
  draft: { label: "Not live yet", tone: "warn" },
  paused: { label: "Paused", tone: "neutral" },
};

const SETUP_PATHS = ["card", "program", "tap-keys", "team", "demo"].map((page) => `/dashboard/${page}`);

export async function Sidebar() {
  const { business, user, businesses } = await requireBusiness();
  const status = STATUS[business.status] ?? STATUS.draft;
  const swatch = {
    background: business.design.backgroundColor,
    color: business.design.accentColor,
  } as CSSProperties;
  const photo = businessPhoto(business);

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <Logo href="/dashboard" />
        <div className="flex items-center gap-1">
          {business.isDemo ? <Badge tone="info">Demo data</Badge> : null}
          {/* On small screens the footer below is hidden, so keep sign-out reachable here. */}
          <form action={logout} className="lg:hidden">
            <button
              type="submit"
              aria-label="Sign out"
              className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink app:rounded-full app:pointer-coarse:size-11"
            >
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>

      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface p-2 app:rounded-2xl app:border-transparent app:shadow-card">
        {photo ? (
          // Ringed like the photo pins on the app's map.
          <Image src={photo} alt="" width={40} height={40} unoptimized className="size-10 shrink-0 rounded-full border-2 border-white object-cover shadow-card" />
        ) : (
          <span
            aria-hidden="true"
            style={swatch}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold"
          >
            {business.design.logoText}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          {businesses.length > 1 ? (
            <div className="w-full">
              <BusinessSwitcher current={business.id} businesses={businesses} />
            </div>
          ) : (
            <p className="w-full truncate text-sm font-semibold text-ink">{business.name}</p>
          )}
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>

      <nav aria-label="Dashboard" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
        <NavLink href="/dashboard" exact icon={<LayoutDashboard aria-hidden="true" />}>
          Home
        </NavLink>
        <NavLink href="/dashboard/customers" icon={<Users aria-hidden="true" />}>
          Customers
        </NavLink>
        <NavLink href="/dashboard/promotions" icon={<Megaphone aria-hidden="true" />}>
          Promotions
        </NavLink>
        <NavLink href="/dashboard/analytics" icon={<ChartColumn aria-hidden="true" />}>
          Analytics
        </NavLink>
        <NavLink href="/dashboard/activity" icon={<History aria-hidden="true" />}>
          Activity
        </NavLink>
        <NavLink href="/dashboard/assistant" icon={<Sparkles aria-hidden="true" />}>
          Assistant
        </NavLink>
        <NavGroup label="Set up" icon={<Wrench aria-hidden="true" />} paths={SETUP_PATHS}>
          <NavLink href="/dashboard/card" icon={<Palette aria-hidden="true" />}>
            Card design
          </NavLink>
          <NavLink href="/dashboard/program" icon={<Gift aria-hidden="true" />}>
            Program
          </NavLink>
          <NavLink href="/dashboard/tap-keys" icon={<Nfc aria-hidden="true" />}>
            Tap keys
          </NavLink>
          <NavLink href="/dashboard/team" icon={<UserPlus aria-hidden="true" />}>
            Team
          </NavLink>
          <NavLink href="/dashboard/demo" icon={<MonitorSmartphone aria-hidden="true" />}>
            Try it as a customer
          </NavLink>
        </NavGroup>
        <NavLink href="/dashboard/settings" icon={<Settings aria-hidden="true" />}>
          Settings
        </NavLink>
      </nav>

      <div className="mt-auto hidden flex-col gap-1 lg:flex">
        <Link
          href={`/staff/${business.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-ink-2 hover:bg-sunken app:rounded-full app:px-3 app:pointer-coarse:h-11"
        >
          <ScanLine className="size-4" aria-hidden="true" />
          Open staff mode
        </Link>
        {user.isAdmin ? (
          <Link
            href="/admin"
            className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm text-ink-2 hover:bg-sunken app:rounded-full app:px-3 app:pointer-coarse:h-11"
          >
            <ShieldCheck className="size-4" aria-hidden="true" />
            Admin console
          </Link>
        ) : null}
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-3">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-ink">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <form action={logout}>
            <button
              type="submit"
              aria-label="Sign out"
              className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken hover:text-ink app:rounded-full app:pointer-coarse:size-11"
            >
              <LogOut className="size-4" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function SidebarSkeleton() {
  return (
    <div className="flex h-full flex-col gap-4 p-4" aria-hidden="true">
      <Logo href={null} />
      <div className="h-16 animate-pulse rounded-xl bg-sunken" />
      <div className="flex gap-1 lg:flex-col">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="h-9 w-28 shrink-0 animate-pulse rounded-lg bg-sunken lg:w-full" />
        ))}
      </div>
    </div>
  );
}
