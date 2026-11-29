"use client";

// Leaflet reads `window` when it loads, so this file is only ever imported through
// next/dynamic with `ssr: false` (see lazy-spot-map.tsx).
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect } from "react";
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { boundsAround, normalizePoint, spotName } from "@/lib/domain/nearby-spots";
import type { DraftSpot, LatLng } from "@/lib/domain/nearby-spots";

/** About a few city blocks across. */
const STREET_ZOOM = 16;
const BRAND = "#ff5a30";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type SpotMapProps = {
  /** Where the map opens. Ignored on a read-only map with spots, which frames them instead. */
  center: LatLng;
  /** The business's own pin: drawn, never editable. */
  shop: LatLng | null;
  spots: DraftSpot[];
  /** Describes the map for screen readers. */
  label: string;
  readOnly?: boolean;
  /** A click on the map where a new spot should go. */
  onAdd?: (point: LatLng) => void;
  /** A spot's handle was dragged here. */
  onMove?: (key: string, point: LatLng) => void;
  /** The map's centre after every pan or zoom. */
  onCenterChange?: (point: LatLng) => void;
  /** Pans to this point whenever `id` changes. */
  focus?: { point: LatLng; id: number } | null;
  className?: string;
};

// The same icon object for the same number, so re-rendering mid-drag never swaps the handle out.
const handles = new Map<string, L.DivIcon>();
function spotHandle(number: number, draggable: boolean): L.DivIcon {
  const cacheKey = `${number}:${draggable}`;
  const cached = handles.get(cacheKey);
  if (cached) return cached;
  const icon = L.divIcon({
    className: "",
    html: `<span class="flex size-7 items-center justify-center rounded-full border-2 border-white bg-brand text-[13px] font-semibold text-white shadow-md ${draggable ? "cursor-move" : ""}">${number}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
  handles.set(cacheKey, icon);
  return icon;
}

let shopIcon: L.DivIcon | null = null;
function shopPin(): L.DivIcon {
  shopIcon ??= L.divIcon({
    className: "",
    html:
      '<span class="flex size-6 items-center justify-center rounded-md border-2 border-white bg-ink shadow-md">' +
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/></svg></span>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
  return shopIcon;
}

function toPoint(latlng: L.LatLng): LatLng | null {
  return normalizePoint({ latitude: latlng.lat, longitude: latlng.lng });
}

/** Clicks add spots; pans and zooms report the centre. */
function MapEvents({ onAdd, onCenterChange }: Pick<SpotMapProps, "onAdd" | "onCenterChange">) {
  const map = useMapEvents({
    click(event) {
      // A double click arrives as two clicks; only the first one drops a spot.
      if (event.originalEvent.detail > 1) return;
      const point = toPoint(event.latlng);
      if (point) onAdd?.(point);
    },
    moveend() {
      const point = toPoint(map.getCenter());
      if (point) onCenterChange?.(point);
    },
  });
  return null;
}

function FocusOn({ focus }: { focus: SpotMapProps["focus"] }) {
  const map = useMap();
  const id = focus?.id;
  useEffect(() => {
    if (!focus) return;
    map.panTo([focus.point.latitude, focus.point.longitude]);
    // Only a new request pans; re-renders with the same id leave the map where the owner put it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, map]);
  return null;
}

/** An OpenStreetMap map with the shop pin and the promotion's circles. */
export function SpotMap({ center, shop, spots, label, readOnly = false, onAdd, onMove, onCenterChange, focus, className }: SpotMapProps) {
  const framed = readOnly ? boundsAround(spots, shop ? [shop] : []) : null;
  const view = framed
    ? {
        bounds: L.latLngBounds(
          [framed[0].latitude, framed[0].longitude],
          [framed[1].latitude, framed[1].longitude],
        ),
        boundsOptions: { padding: [24, 24] as [number, number], maxZoom: 17 },
      }
    : { center: [center.latitude, center.longitude] as [number, number], zoom: STREET_ZOOM };

  return (
    // `isolate` keeps Leaflet's high z-index panes from covering the dashboard's own menus.
    <div className={className ? `isolate ${className}` : "isolate"} role="region" aria-label={label}>
      <MapContainer
        {...view}
        className="size-full rounded-xl"
        scrollWheelZoom={false}
        // Zooming on a double click would move the map under the spot that click just dropped.
        doubleClickZoom={readOnly}
        keyboard
      >
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} />
        {readOnly ? null : <MapEvents onAdd={onAdd} onCenterChange={onCenterChange} />}
        <FocusOn focus={focus} />
        {spots.map((spot) => (
          <Circle
            key={`circle-${spot.key}`}
            center={[spot.latitude, spot.longitude]}
            radius={spot.radiusMeters}
            interactive={false}
            pathOptions={{ color: BRAND, weight: 2, fillColor: BRAND, fillOpacity: 0.15 }}
          />
        ))}
        {spots.map((spot, index) => (
          <Marker
            key={`handle-${spot.key}`}
            position={[spot.latitude, spot.longitude]}
            icon={spotHandle(index + 1, !readOnly)}
            draggable={!readOnly}
            keyboard={false}
            title={readOnly ? spotName(spot, index) : `${spotName(spot, index)}: drag to move`}
            eventHandlers={
              readOnly
                ? {}
                : {
                    drag(event) {
                      const point = toPoint((event.target as L.Marker).getLatLng());
                      if (point) onMove?.(spot.key, point);
                    },
                    dragend(event) {
                      const point = toPoint((event.target as L.Marker).getLatLng());
                      if (point) onMove?.(spot.key, point);
                    },
                  }
            }
          />
        ))}
        {shop ? (
          <Marker position={[shop.latitude, shop.longitude]} icon={shopPin()} interactive={false} keyboard={false} zIndexOffset={-100}>
            <Tooltip permanent direction="top" offset={[0, -12]}>
              Your shop
            </Tooltip>
          </Marker>
        ) : null}
      </MapContainer>
      <span className="sr-only">
        {spots.length === 0 ? "No spots yet." : spots.map((spot, index) => `${spotName(spot, index)}, ${spot.radiusMeters} m`).join("; ")}
      </span>
    </div>
  );
}
