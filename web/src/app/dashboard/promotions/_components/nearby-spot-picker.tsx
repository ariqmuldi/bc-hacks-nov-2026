"use client";

import { Crosshair, LocateFixed, Plus, Store, X } from "lucide-react";
import { useRef, useState } from "react";
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import {
  addSpot,
  canAddSpot,
  hasSpotAt,
  MAP_FALLBACK_CENTER,
  moveSpot,
  NEARBY_RADIUS_STEP,
  removeSpot,
  renameSpot,
  resizeSpot,
  serializeSpots,
  spotName,
} from "@/lib/domain/nearby-spots";
import type { DraftSpot, LatLng } from "@/lib/domain/nearby-spots";
import {
  NEARBY_LABEL_MAX,
  NEARBY_MAX_RADIUS,
  NEARBY_MAX_SPOTS,
  NEARBY_MIN_RADIUS,
} from "@/lib/domain/promotion-triggers";
import { LazySpotMap } from "./lazy-spot-map";

type Props = {
  /** The business's own pin, if it has one. */
  shop: LatLng | null;
  /** Kept by the builder, so switching "When" away and back doesn't lose them. */
  spots: DraftSpot[];
  setSpots: Dispatch<SetStateAction<DraftSpot[]>>;
  /** The action's error for the `spots` field. */
  error?: string;
};

/** Enter in a spot's name would submit the whole promotion; here it does nothing. */
function keepFormOpen(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
}

/** Pick up to five circles on a map. Writes them to a hidden `spots` field as JSON. */
export function NearbySpotPicker({ shop, spots, setSpots, error }: Props) {
  // Coming back to this picker opens the map on the spots already placed.
  const [start] = useState<LatLng>(() => spots[0] ?? shop ?? MAP_FALLBACK_CENTER);
  const [focus, setFocus] = useState<{ point: LatLng; id: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [warning, setWarning] = useState("");
  const center = useRef<LatLng>(start);
  const full = !canAddSpot(spots);
  const shopTaken = shop === null || hasSpotAt(spots, shop);

  function add(point: LatLng, label = "") {
    if (hasSpotAt(spots, point)) {
      setWarning("There's already a spot there. Move the map, or drag that spot's handle.");
      return;
    }
    const next = addSpot(spots, point, undefined, label);
    if (next === spots) return;
    setSpots(next);
    setWarning("");
    setAnnouncement(`Added ${spotName(next[next.length - 1], next.length - 1)}. ${next.length} of ${NEARBY_MAX_SPOTS} spots.`);
  }

  function remove(spot: DraftSpot, index: number) {
    setSpots(removeSpot(spots, spot.key));
    setAnnouncement(`Removed ${spotName(spot, index)}.`);
  }

  const hint =
    spots.length === 0
      ? "Click the map to drop a spot, or use the buttons below."
      : full
        ? `That's the most one promotion can have (${NEARBY_MAX_SPOTS}). Remove one to add another.`
        : `Click the map to add another (${spots.length} of ${NEARBY_MAX_SPOTS}). Drag a numbered handle to move it.`;

  return (
    <div className="flex flex-col gap-3">
      <input type="hidden" name="spots" value={serializeSpots(spots)} />

      <div className="h-72 w-full overflow-hidden rounded-xl border border-line sm:h-96">
        <LazySpotMap
          className="size-full"
          label={`Map for placing spots. ${shop ? "Your shop is marked." : ""} Click to drop a spot.`}
          center={start}
          shop={shop}
          spots={spots}
          focus={focus}
          onAdd={(point) => add(point)}
          onMove={(key, point) => setSpots((current) => moveSpot(current, key, point))}
          onCenterChange={(point) => {
            center.current = point;
          }}
        />
      </div>

      <p className="text-[13px] text-muted">{hint} Zoom with + and −.</p>
      <p className="sr-only" role="status">
        {announcement}
      </p>
      <p className="text-[13px] text-warn empty:hidden" role="status">
        {warning}
      </p>
      {error ? (
        <p role="alert" className="text-[13px] text-bad">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={full || shopTaken}
          title={shop === null ? "Add your shop's location in Settings first." : undefined}
          onClick={() => {
            if (!shop) return;
            add(shop, "My shop");
            setFocus({ point: shop, id: Date.now() });
          }}
        >
          <Store aria-hidden="true" />
          Add my shop
        </Button>
        <Button variant="secondary" size="sm" disabled={full} onClick={() => add(center.current)}>
          <Plus aria-hidden="true" />
          Add spot at map centre
        </Button>
        {shop ? (
          <Button variant="ghost" size="sm" onClick={() => setFocus({ point: shop, id: Date.now() })}>
            <LocateFixed aria-hidden="true" />
            Back to my shop
          </Button>
        ) : null}
      </div>
      {shop === null ? (
        <p className="text-[13px] text-muted">Your shop has no pin yet, so the map starts at UBC Okanagan.</p>
      ) : null}

      {spots.length > 0 ? (
        <ol className="flex flex-col divide-y divide-line rounded-xl border border-line">
          {spots.map((spot, index) => {
            const name = spotName(spot, index);
            return (
              <li key={spot.key} className="flex flex-wrap items-end gap-x-4 gap-y-3 p-3">
                <span
                  className="flex size-7 shrink-0 items-center justify-center self-center rounded-full bg-brand text-[13px] font-semibold text-white"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <div className="flex min-w-40 flex-1 flex-col gap-1.5">
                  <label htmlFor={`spot-label-${spot.key}`} className="text-[13px] font-medium text-ink-2">
                    Spot {index + 1} name <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <Input
                    id={`spot-label-${spot.key}`}
                    value={spot.label}
                    maxLength={NEARBY_LABEL_MAX}
                    placeholder="The Commons"
                    onKeyDown={keepFormOpen}
                    onChange={(change) => setSpots((current) => renameSpot(current, spot.key, change.target.value))}
                  />
                </div>
                <div className="flex min-w-44 flex-1 flex-col gap-1.5">
                  <label htmlFor={`spot-radius-${spot.key}`} className="flex justify-between text-[13px] font-medium text-ink-2">
                    Radius
                    <output htmlFor={`spot-radius-${spot.key}`} className="tabular-nums text-ink">
                      {spot.radiusMeters} m
                    </output>
                  </label>
                  <input
                    id={`spot-radius-${spot.key}`}
                    type="range"
                    min={NEARBY_MIN_RADIUS}
                    max={NEARBY_MAX_RADIUS}
                    step={NEARBY_RADIUS_STEP}
                    value={spot.radiusMeters}
                    aria-valuetext={`${spot.radiusMeters} metres`}
                    onChange={(change) => setSpots((current) => resizeSpot(current, spot.key, Number(change.target.value)))}
                    className="h-10 w-full accent-brand"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Move ${name} to the map centre`}
                    title="Move to map centre"
                    onClick={() => setSpots((current) => moveSpot(current, spot.key, center.current))}
                  >
                    <Crosshair aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${name}`}
                    title="Remove"
                    onClick={() => remove(spot, index)}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
