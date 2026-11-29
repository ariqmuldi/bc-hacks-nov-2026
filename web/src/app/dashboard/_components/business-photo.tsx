import { ImagePlus } from "lucide-react";
import Image from "next/image";
import { LinkButton } from "@/components/ui/button";
import type { Business } from "@/lib/db/schema";

/*
 * The app's bundled photos for categories whose picture is CC0 (credits in mobile/README.md),
 * so no attribution line is needed here. Other categories fall back to the card's colour.
 */
const CATEGORY_PHOTOS: Record<string, string> = {
  coffee: "/photos/coffee.jpg",
  dessert: "/photos/dessert.jpg",
  restaurant: "/photos/restaurant.jpg",
};

/** The business's own banner image, else a stock one for its category, else nothing. */
export function businessPhoto(business: Business): string | null {
  return business.design.heroDataUrl || CATEGORY_PHOTOS[business.category] || null;
}

/** A profile cover, drawn like the photo cards in the app. */
export function CoverPhoto({ business }: { business: Business }) {
  const photo = businessPhoto(business);
  return (
    <section
      aria-label="Cover photo"
      style={{ backgroundColor: business.design.backgroundColor }}
      className="relative flex min-h-56 flex-col items-start justify-end gap-4 overflow-hidden rounded-[30px] p-5 pt-20 text-white shadow-pass sm:min-h-72 sm:p-7 sm:pt-20"
    >
      {photo ? <Image src={photo} alt="" fill unoptimized preload className="object-cover" /> : null}
      {/* Darkens the photo so white text stays readable over any picture. */}
      <div aria-hidden="true" className="absolute inset-0 bg-linear-to-b from-black/25 via-black/35 to-black/80" />
      <LinkButton
        href="/dashboard/card"
        variant="secondary"
        size="sm"
        className="absolute top-4 right-4"
      >
        <ImagePlus aria-hidden="true" />
        Change photo
      </LinkButton>
      <div className="relative">
        <p className="text-2xl font-semibold tracking-tight sm:text-3xl">{business.name}</p>
        {business.tagline ? <p className="mt-1 text-sm text-white/90">{business.tagline}</p> : null}
      </div>
    </section>
  );
}
