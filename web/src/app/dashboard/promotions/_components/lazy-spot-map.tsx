"use client";

import dynamic from "next/dynamic";

/**
 * The spot map, loaded in the browser only: Leaflet touches `window` as soon as it's imported.
 * Give it a sized wrapper; the placeholder fills the same box while the map loads.
 */
export const LazySpotMap = dynamic(() => import("./spot-map").then((module) => module.SpotMap), {
  ssr: false,
  loading: () => <div className="size-full animate-pulse rounded-xl bg-sunken" aria-hidden="true" />,
});
