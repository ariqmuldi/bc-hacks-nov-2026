import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "Staff mode", template: "%s · Loop staff" },
  description: "Stamp cards, redeem rewards and look up customers at the counter.",
  // No start_url in the manifest, so a home-screen install opens the business's own staff page.
  manifest: "/staff/staff.webmanifest",
  appleWebApp: { capable: true, title: "Loop Staff", statusBarStyle: "default" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#f6f5f1",
  width: "device-width",
  initialScale: 1,
};

export default function StaffLayout({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen flex-1 flex-col bg-canvas">{children}</div>;
}
