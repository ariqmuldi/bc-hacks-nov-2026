import type { Metadata } from "next";
import { Suspense } from "react";
import { Sidebar, SidebarSkeleton } from "./_components/sidebar";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · Loop" } };

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex min-h-screen flex-col lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <aside className="border-b border-line bg-canvas lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-r lg:border-b-0">
        <Suspense fallback={<SidebarSkeleton />}>
          <Sidebar />
        </Suspense>
      </aside>
      <main className="min-w-0">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">{children}</div>
      </main>
    </div>
  );
}
