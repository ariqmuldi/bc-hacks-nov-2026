"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";

// The Shape Detection API isn't in TypeScript's DOM types yet.
type Detector = { detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

type Props = {
  /** Called once with the text of the first QR code seen. */
  onResult: (text: string) => void;
  onCancel: () => void;
};

/**
 * Reads a QR code with the device camera. Uses the browser's built-in detector where
 * there is one and falls back to a JavaScript decoder (Safari on iPhone and iPad).
 */
export function QrScanner({ onResult, onCancel }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const report = useEffectEvent(onResult);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    const canvas = document.createElement("canvas");

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser can't use the camera here. Type the card code instead.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch {
        setError("Camera access is blocked. Allow the camera for this site, or type the card code instead.");
        return;
      }
      const video = videoRef.current;
      if (stopped || !video) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});
      setReady(true);

      const BarcodeDetector = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
      let detector: Detector | null = null;
      if (BarcodeDetector) {
        try {
          detector = new BarcodeDetector({ formats: ["qr_code"] });
        } catch {
          detector = null;
        }
      }
      const decode = detector ? null : (await import("jsqr")).default;

      const tick = async () => {
        if (stopped) return;
        let text: string | null = null;
        if (video.readyState >= 2 && video.videoWidth > 0) {
          if (detector) {
            try {
              text = (await detector.detect(video))[0]?.rawValue ?? null;
            } catch {
              text = null;
            }
          } else if (decode) {
            const scale = Math.min(1, 720 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (context) {
              context.drawImage(video, 0, 0, canvas.width, canvas.height);
              const image = context.getImageData(0, 0, canvas.width, canvas.height);
              text = decode(image.data, image.width, image.height)?.data || null;
            }
          }
        }
        if (stopped) return;
        if (text) {
          stopped = true;
          report(text);
          return;
        }
        timer = window.setTimeout(tick, 140);
      };
      void tick();
    };
    void start();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      if (stream) for (const track of stream.getTracks()) track.stop();
    };
  }, []);

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <FormMessage tone="error">{error}</FormMessage>
      ) : (
        <div className="relative overflow-hidden rounded-3xl bg-ink">
          <video ref={videoRef} muted playsInline className="aspect-square w-full object-cover" aria-label="Camera view" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-[14%] rounded-3xl border-2 border-white/80" />
          <p role="status" className="absolute inset-x-0 bottom-3 text-center text-[13px] text-white">
            {ready ? "Point the camera at the QR code on the customer's card" : "Starting the camera…"}
          </p>
        </div>
      )}
      <Button variant="secondary" size="lg" onClick={onCancel}>
        {error ? "Close" : "Cancel"}
      </Button>
    </div>
  );
}
