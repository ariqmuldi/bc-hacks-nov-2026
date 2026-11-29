"use client";

import {
  CircleCheck,
  Gift,
  LogOut,
  Minus,
  MonitorSmartphone,
  Plus,
  ScanLine,
  Search,
  Tag,
  TriangleAlert,
  Undo2,
  UserPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { FormEvent } from "react";
import { LogoMark } from "@/components/logo";
import { QrCode } from "@/components/qr-code";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { WalletCard } from "@/components/wallet-card";
import { cn } from "@/lib/cn";
import type { CardDesign } from "@/lib/db/json-types";
import type { ShiftItem, StaffCustomer } from "@/lib/services/staff";
import { parseDollars } from "@/lib/services/staff-utils";
import { formatRelative, formatShortDate } from "@/lib/time";
import {
  addStampsAtCounter,
  deactivateTapKeyAtCounter,
  openScannedCard,
  redeemAtCounter,
  searchCustomers,
  signOutStaff,
  undoAtCounter,
} from "../actions";
import type { CounterResult } from "../actions";
import { QrScanner } from "./qr-scanner";

export type TapKeyInfo = { id: string; publicId: string; name: string; secure: boolean };

type Props = {
  slug: string;
  businessName: string;
  design: CardDesign;
  actorName: string;
  /** Owners and managers reach staff mode from their dashboard session. */
  canManage: boolean;
  programStatus: "draft" | "live" | "paused";
  joinUrl: string;
  tapKeys: TapKeyInfo[];
  initialActivity: ShiftItem[];
  initialNow: number;
};

type Banner = { tone: "good" | "info" | "error"; headline: string; notes: string[] };
type View = "home" | "scan" | "enroll";

const MAX_QUANTITY = 5;

const BANNER_STYLES: Record<Banner["tone"], string> = {
  good: "border-good/30 bg-good-soft text-good",
  info: "border-info/30 bg-info-soft text-info",
  error: "border-bad/30 bg-bad-soft text-bad",
};

/** The counter screen: find a customer, stamp, redeem, undo. Built for touch (TAP-10 to TAP-13). */
export function StaffConsole({
  slug,
  businessName,
  design,
  actorName,
  canManage,
  programStatus,
  joinUrl,
  tapKeys,
  initialActivity,
  initialNow,
}: Props) {
  const router = useRouter();
  const [view, setView] = useState<View>("home");
  const [customer, setCustomer] = useState<StaffCustomer | null>(null);
  const [results, setResults] = useState<StaffCustomer[] | null>(null);
  const [query, setQuery] = useState("");
  const [banner, setBanner] = useState<Banner | null>(null);
  const [activity, setActivity] = useState(initialActivity);
  const [quantity, setQuantity] = useState(1);
  const [amount, setAmount] = useState("");
  const [justStamped, setJustStamped] = useState(false);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [now, setNow] = useState(initialNow);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, []);

  const fail = (message: string, signedOut?: boolean) => {
    setBanner({ tone: "error", headline: message, notes: [] });
    // The page shows the PIN pad again once the session is gone.
    if (signedOut) router.refresh();
  };

  const openCustomer = (next: StaffCustomer) => {
    setCustomer(next);
    setResults(null);
    setQuery("");
    setQuantity(1);
    setAmount("");
    setJustStamped(false);
    setView("home");
  };

  const closeCustomer = () => {
    setCustomer(null);
    setBanner(null);
    setJustStamped(false);
  };

  const applyResult = (result: CounterResult, stamped: boolean) => {
    if (result.activity) setActivity(result.activity);
    if (result.customer) setCustomer(result.customer);
    if (!result.ok) {
      fail(result.message, result.signedOut);
      return;
    }
    setBanner({ tone: result.tone, headline: result.headline, notes: result.notes });
    setJustStamped(stamped);
    setQuantity(1);
    setAmount("");
  };

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (text.length < 2) return;
    startTransition(async () => {
      const result = await searchCustomers(slug, text);
      if (!result.ok) {
        fail(result.message, result.signedOut);
        return;
      }
      setBanner(null);
      if (result.customers.length === 1) openCustomer(result.customers[0]);
      else setResults(result.customers);
    });
  };

  const onScanned = (text: string) => {
    setView("home");
    startTransition(async () => {
      const result = await openScannedCard(slug, text);
      if (!result.ok) {
        fail(result.message, result.signedOut);
        return;
      }
      setBanner(null);
      openCustomer(result.customers[0]);
    });
  };

  const amountCents = parseDollars(amount);
  const amountInvalid = amountCents === undefined;

  const onStamp = () => {
    if (!customer || amountInvalid) return;
    startTransition(async () => {
      applyResult(await addStampsAtCounter(slug, { cardId: customer.cardId, quantity, amountCents }), true);
    });
  };

  const onRedeem = (rewardId: string) => {
    if (!customer) return;
    startTransition(async () => {
      applyResult(await redeemAtCounter(slug, { cardId: customer.cardId, rewardId }), false);
    });
  };

  const onUndo = (item: ShiftItem) => {
    startTransition(async () => {
      const result = await undoAtCounter(slug, item.eventId);
      // Only swap the open card if the undo was for the customer on screen.
      if (result.customer && customer && result.customer.cardId !== customer.cardId) {
        applyResult({ ...result, customer }, false);
      } else {
        applyResult(result, false);
      }
    });
  };

  const onDeactivate = (tapKeyId: string) => {
    startTransition(async () => {
      const result = await deactivateTapKeyAtCounter(slug, tapKeyId);
      setConfirmKey(null);
      if (!result.ok) fail(result.message, result.signedOut);
      else setBanner({ tone: "info", headline: result.message, notes: [] });
    });
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col gap-4 px-4 pt-4 pb-10">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <LogoMark className="size-8 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-ink">{businessName}</p>
            <p className="truncate text-[13px] text-muted">Staff mode · {actorName}</p>
          </div>
        </div>
        {canManage ? (
          <Link
            href="/dashboard"
            className="flex h-10 shrink-0 items-center rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink hover:bg-sunken"
          >
            Dashboard
          </Link>
        ) : (
          <form action={signOutStaff}>
            <button
              type="submit"
              className="flex h-10 shrink-0 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink hover:bg-sunken"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </button>
          </form>
        )}
      </header>

      {programStatus === "paused" ? (
        <p className="rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          The program is paused. Stamps are on hold; rewards customers already earned can still be redeemed.
        </p>
      ) : null}
      {programStatus === "draft" ? (
        <p className="rounded-2xl border border-info/30 bg-info-soft px-4 py-3 text-sm text-info">
          Not live yet. You can test stamping here, but customers can&apos;t join or tap until a manager goes live.
        </p>
      ) : null}

      <div aria-live="assertive" className="empty:hidden">
        {banner ? (
          <div className={cn("animate-rise rounded-2xl border px-4 py-3", BANNER_STYLES[banner.tone])}>
            <p className="flex items-center gap-2 text-xl font-semibold">
              {banner.tone === "error" ? (
                <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
              ) : (
                <CircleCheck className="size-5 shrink-0" aria-hidden="true" />
              )}
              {banner.headline}
            </p>
            {banner.notes.map((note) => (
              <p key={note} className="mt-0.5 text-sm text-ink-2">
                {note}
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {view === "scan" ? <QrScanner onResult={onScanned} onCancel={() => setView("home")} /> : null}

      {view === "enroll" ? (
        <section className="flex flex-col items-center gap-3 rounded-3xl border border-line bg-surface p-5 text-center shadow-card">
          <h2 className="text-lg font-semibold">New customer</h2>
          <p className="text-sm text-muted">
            Ask them to scan this with their phone camera. Their card is added with the welcome stamp.
          </p>
          <div className="w-56 overflow-hidden rounded-2xl border border-line p-2">
            <QrCode value={joinUrl} label={`Join ${businessName}`} />
          </div>
          <p className="font-mono text-xs break-all text-muted">{joinUrl}</p>
          <Button variant="secondary" size="lg" className="w-full" onClick={() => setView("home")}>
            Done
          </Button>
        </section>
      ) : null}

      {view === "home" && !customer ? (
        <section className="flex flex-col gap-3">
          <Button size="lg" className="h-16 w-full text-lg" onClick={() => setView("scan")} disabled={pending}>
            <ScanLine className="size-6" aria-hidden="true" />
            Scan a card
          </Button>
          <form onSubmit={onSearch} role="search" className="flex gap-2">
            <label htmlFor="staff-search" className="sr-only">
              Find a customer by card code, name or phone
            </label>
            <input
              id="staff-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Card code, name or phone"
              autoComplete="off"
              enterKeyHint="search"
              className="h-12 min-w-0 flex-1 rounded-2xl border border-line-strong bg-surface px-4 text-base text-ink placeholder:text-faint focus:border-series-1 focus:outline-none focus:ring-2 focus:ring-series-1/20"
            />
            <Button type="submit" variant="secondary" size="lg" disabled={pending || query.trim().length < 2}>
              <Search aria-hidden="true" />
              Find
            </Button>
          </form>

          {results ? (
            results.length === 0 ? (
              <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
                No customer matches that. Check the code on their card, or add them as a new customer.
              </p>
            ) : (
              <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {results.map((item) => (
                  <li key={item.cardId} className="border-b border-line last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openCustomer(item)}
                      className="flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-sunken"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-base font-medium text-ink">{item.name}</span>
                        <span className="block font-mono text-xs text-muted">{item.scanCode}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {item.rewards.length > 0 ? <Badge tone="good">Reward ready</Badge> : null}
                        <span className="text-sm tabular-nums text-ink-2">
                          {item.stamps}/{item.stampsRequired}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          <Button variant="secondary" size="lg" className="w-full" onClick={() => setView("enroll")}>
            <UserPlus aria-hidden="true" />
            New customer
          </Button>
        </section>
      ) : null}

      {view === "home" && customer ? (
        <section aria-label={`Customer ${customer.name}`} className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold">{customer.name}</h2>
              <p className="text-[13px] text-muted">
                <span className="font-mono">{customer.scanCode}</span> · {customer.visitCount}{" "}
                {customer.visitCount === 1 ? "visit" : "visits"}
                {customer.lastVisitAt
                  ? ` · last ${formatRelative(new Date(customer.lastVisitAt), new Date(Math.max(now, customer.lastVisitAt)))}`
                  : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={closeCustomer}
              aria-label="Close this customer"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink-2 hover:bg-sunken"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          {customer.blocked ? (
            <p role="alert" className="rounded-2xl border border-bad/30 bg-bad-soft px-4 py-3 text-sm text-bad">
              This card is blocked and can&apos;t earn stamps. Ask a manager.
            </p>
          ) : null}
          {customer.removed ? (
            <p className="rounded-2xl border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
              This customer removed the card from their phone. A stamp puts it back in your active list.
            </p>
          ) : null}

          <WalletCard
            design={design}
            businessName={businessName}
            stamps={customer.stamps}
            stampsRequired={customer.stampsRequired}
            rewardTitle={customer.rewardTitle}
            rewardsAvailable={customer.rewards.length}
            message={customer.message}
            highlightStamp={justStamped && customer.stamps > 0 ? customer.stamps - 1 : null}
          />

          {customer.rewards.map((reward) => (
            <Button
              key={reward.id}
              variant="brand"
              size="lg"
              className="h-14 w-full text-base"
              disabled={pending}
              onClick={() => onRedeem(reward.id)}
            >
              <Gift aria-hidden="true" />
              Redeem {reward.title.toLowerCase()}
              {reward.expiresAt ? (
                <span className="font-normal opacity-80">· expires {formatShortDate(new Date(reward.expiresAt))}</span>
              ) : null}
            </Button>
          ))}

          {customer.offer ? (
            <p className="flex items-start gap-2 rounded-2xl border border-brand/30 bg-brand-soft px-4 py-3 text-sm text-ink-2">
              <Tag className="mt-0.5 size-4 shrink-0 text-brand-ink" aria-hidden="true" />
              <span>
                <span className="font-semibold text-ink">{customer.offer.title}.</span> {customer.offer.description}{" "}
                {customer.offer.changesStamps
                  ? "Applies automatically to the next stamp."
                  : "Hand it over with their next stamp."}
              </span>
            </p>
          ) : null}

          <div className="rounded-3xl border border-line bg-surface p-4 shadow-card">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink">Items in this order</p>
                <p className="text-[13px] text-muted">One stamp each, up to {MAX_QUANTITY}.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="One fewer"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  className="flex size-12 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-sunken disabled:text-faint"
                >
                  <Minus className="size-5" aria-hidden="true" />
                </button>
                <output aria-live="polite" className="w-8 text-center text-2xl font-semibold tabular-nums">
                  {quantity}
                </output>
                <button
                  type="button"
                  aria-label="One more"
                  disabled={quantity >= MAX_QUANTITY}
                  onClick={() => setQuantity((value) => Math.min(MAX_QUANTITY, value + 1))}
                  className="flex size-12 items-center justify-center rounded-xl border border-line-strong bg-surface text-ink hover:bg-sunken disabled:text-faint"
                >
                  <Plus className="size-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <label htmlFor="order-amount" className="text-sm text-ink">
                Order total <span className="text-muted">(optional)</span>
              </label>
              <div className="relative w-36">
                <span aria-hidden="true" className="absolute top-1/2 left-3 -translate-y-1/2 text-muted">
                  $
                </span>
                <input
                  id="order-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  placeholder="0.00"
                  aria-invalid={amountInvalid}
                  aria-describedby={amountInvalid ? "order-amount-error" : undefined}
                  className={cn(
                    "h-12 w-full rounded-xl border bg-surface pr-3 pl-7 text-right text-base tabular-nums text-ink focus:outline-none focus:ring-2",
                    amountInvalid
                      ? "border-bad focus:ring-bad/20"
                      : "border-line-strong focus:border-series-1 focus:ring-series-1/20",
                  )}
                />
              </div>
            </div>
            {amountInvalid ? (
              <p id="order-amount-error" role="alert" className="mt-1 text-right text-[13px] text-bad">
                Enter an amount like 12.50, or leave it empty.
              </p>
            ) : null}
            <Button
              size="lg"
              className="mt-4 h-16 w-full text-lg"
              disabled={pending || customer.blocked || amountInvalid || programStatus === "paused"}
              onClick={onStamp}
            >
              {pending ? "Working…" : `Add ${quantity} ${quantity === 1 ? "stamp" : "stamps"}`}
            </Button>
          </div>

          <Button variant="secondary" size="lg" className="w-full" onClick={closeCustomer}>
            Next customer
          </Button>
        </section>
      ) : null}

      <section aria-label="Your recent actions" className="mt-2">
        <h2 className="mb-2 text-[13px] font-semibold tracking-wide text-muted uppercase">Your last 12 hours</h2>
        {activity.length === 0 ? (
          <p className="rounded-2xl border border-line bg-surface px-4 py-5 text-center text-sm text-muted">
            Stamps and redemptions you make here show up in this list. You can undo one for 10 minutes.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {activity.map((item) => (
              <li key={item.eventId} className="flex min-h-14 items-center gap-3 border-b border-line px-4 py-2 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className={cn("truncate text-sm text-ink", item.undone && "text-muted line-through")}>
                    <span className="font-medium">{item.customer}</span> · {item.title}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {/* The clock here ticks every 20 seconds, so a brand-new action can be "ahead" of it. */}
                    {formatRelative(new Date(item.at), new Date(Math.max(now, item.at)))}
                    {item.detail ? ` · ${item.detail}` : ""}
                    {item.undone ? " · undone" : ""}
                  </p>
                </div>
                {item.canUndo && now - item.at < 10 * 60_000 ? (
                  <Button variant="secondary" size="sm" className="h-10" disabled={pending} onClick={() => onUndo(item)}>
                    <Undo2 aria-hidden="true" />
                    Undo
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {tapKeys.length > 0 ? (
        <section aria-label="Tap keys" className="mt-2">
          <h2 className="mb-2 text-[13px] font-semibold tracking-wide text-muted uppercase">Tap keys</h2>
          <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            {tapKeys.map((tapKey) => (
              <li key={tapKey.id} className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 last:border-b-0">
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium text-ink">{tapKey.name}</p>
                  <p className="text-xs text-muted">{tapKey.secure ? "Secure tag" : "Plain sticker"}</p>
                </div>
                <Link
                  href={`/counter/${tapKey.publicId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-10 items-center gap-1.5 rounded-xl border border-line-strong bg-surface px-3 text-[13px] text-ink hover:bg-sunken"
                >
                  <MonitorSmartphone className="size-4" aria-hidden="true" />
                  Counter display
                </Link>
                {confirmKey === tapKey.id ? (
                  <>
                    <Button variant="danger" size="sm" className="h-10" disabled={pending} onClick={() => onDeactivate(tapKey.id)}>
                      Yes, switch it off
                    </Button>
                    <Button variant="ghost" size="sm" className="h-10" onClick={() => setConfirmKey(null)}>
                      Keep
                    </Button>
                  </>
                ) : (
                  <Button variant="ghost" size="sm" className="h-10 text-bad" onClick={() => setConfirmKey(tapKey.id)}>
                    Lost it?
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-muted">
            Switching a key off stops its taps from counting right away. A manager can switch it back on from the dashboard.
          </p>
        </section>
      ) : null}
    </div>
  );
}
