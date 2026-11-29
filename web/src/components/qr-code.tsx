import QRCode from "qrcode";
import { cn } from "@/lib/cn";

type Props = {
  value: string;
  /** Describes what scanning the code does, for screen readers. */
  label: string;
  className?: string;
  /** Quiet-zone modules around the code. Scanners need at least 2. */
  margin?: number;
};

/** Renders a QR code as inline SVG. Works in Server and Client Components. */
export function QrCode({ value, label, className, margin = 2 }: Props) {
  const qr = QRCode.create(value, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const data = qr.modules.data;
  let path = "";
  for (let y = 0; y < size; y++) {
    let runStart = -1;
    for (let x = 0; x <= size; x++) {
      const dark = x < size && data[y * size + x] === 1;
      if (dark && runStart < 0) runStart = x;
      if (!dark && runStart >= 0) {
        path += `M${runStart + margin} ${y + margin}h${x - runStart}v1h-${x - runStart}z`;
        runStart = -1;
      }
    }
  }
  const total = size + margin * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      className={cn("block h-auto w-full", className)}
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={path} fill="#16171c" />
    </svg>
  );
}
