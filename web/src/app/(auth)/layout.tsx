import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { WalletCard } from "@/components/wallet-card";
import { defaultDesign } from "@/lib/domain/defaults";

const previewDesign = {
  ...defaultDesign("The Library Café", "coffee"),
  rewardLine: "Buy 9, get your 10th coffee free",
};

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">{children}</div>
        <p className="text-[13px] text-muted">Loop is a working name. Built for BC Hacks 2026.</p>
      </div>
      <aside className="relative hidden items-center justify-center overflow-hidden bg-ink p-12 lg:flex">
        <div className="w-full max-w-sm">
          <p className="mb-6 text-3xl leading-tight font-semibold tracking-tight text-white">
            The stamp card your customers can&apos;t lose, and a direct line to their lock screen.
          </p>
          <div className="rotate-[-3deg]">
            <WalletCard
              design={previewDesign}
              businessName="The Library Café"
              stamps={7}
              stampsRequired={10}
              rewardTitle="Free coffee"
              message="7/10. 3 more for a free coffee."
            />
          </div>
        </div>
      </aside>
    </div>
  );
}
