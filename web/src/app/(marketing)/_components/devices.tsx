import Image from "next/image";
import { cn } from "@/lib/cn";

// Apple's own product bezels (Apple Design Resources), drawn as Apple supplies them,
// over real screens. Every screen inside is a 402 x 874 pt iPhone capture at 3x
// (1206 x 2622) or a 1280 x 800 pt browser capture at 2x.

const SHADOW =
  "[filter:drop-shadow(0_2px_3px_rgb(0_0_0/0.10))_drop-shadow(0_20px_30px_rgb(0_0_0/0.12))_drop-shadow(0_44px_56px_rgb(0_0_0/0.08))]";

type PhoneProps = {
  src: string;
  alt: string;
  /** The phone's rendered width, for the image `sizes` attribute. */
  sizes: string;
  className?: string;
  preload?: boolean;
};

/**
 * iPhone 18 Pro Max, Silver. Measured from the PNG's alpha channel: frame 1470 x 3000 px,
 * screen cutout x=75 y=66 w=1320 h=2868 with corners curving over ~212 px. The cutout's
 * shape matches a 402 x 874 pt screen to within 0.1%. The Dynamic Island is part of the PNG.
 */
export function IPhone({ src, alt, sizes, className, preload }: PhoneProps) {
  return (
    <div className={cn("relative aspect-[1470/3000] shrink-0", SHADOW, className)}>
      <div className="absolute top-[2.2%] left-[5.102%] h-[95.6%] w-[89.796%] overflow-hidden rounded-[15.4%/7.1%] bg-black">
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          quality={90}
          preload={preload}
          loading={preload ? "eager" : undefined}
          className="object-cover"
        />
      </div>
      <Image
        src="/landing/iphone-18-pro-max-silver.png"
        alt=""
        fill
        sizes={sizes}
        preload={preload}
        loading={preload ? "eager" : undefined}
        className="pointer-events-none select-none"
      />
    </div>
  );
}

type MacProps = {
  screens: { src: string; alt: string }[];
  /** Index of the screen on show; the others stay loaded underneath so switching never flashes. */
  active: number;
  sizes: string;
  className?: string;
};

/**
 * MacBook Pro 16-inch, Space Black. Frame 4260 x 2840 px; the display is 3456 x 2234 px at
 * (402, 303). The top 74 px of it is the menu bar strip around the notch (black, as in a
 * full-screen app), and the page fills the rest: 1280 x 800 pt.
 */
export function MacBook({ screens, active, sizes, className }: MacProps) {
  return (
    <div className={cn("relative aspect-[4260/2840]", SHADOW, className)}>
      <div className="absolute top-[10.669%] left-[9.437%] h-[78.662%] w-[81.127%] overflow-hidden rounded-t-[0.9%] bg-black">
        <div className="absolute inset-x-0 top-[3.31%] bottom-0">
          {screens.map((screen, index) => (
            <Image
              key={screen.src}
              src={screen.src}
              alt={screen.alt}
              fill
              sizes={sizes}
              quality={90}
              aria-hidden={index !== active}
              className={cn(
                "object-cover object-top transition-opacity duration-500",
                index === active ? "opacity-100" : "opacity-0",
              )}
            />
          ))}
        </div>
      </div>
      <Image
        src="/landing/macbook-pro-16-space-black.png"
        alt=""
        fill
        sizes={sizes}
        className="pointer-events-none select-none"
      />
    </div>
  );
}
