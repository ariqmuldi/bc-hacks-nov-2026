import type { Metadata } from "next";
import { Suspense } from "react";
import { Sidebar, SidebarSkeleton } from "./_components/sidebar";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · Loop" } };

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="app-theme flex min-h-screen flex-col lg:grid lg:grid-cols-[256px_minmax(0,1fr)]">
      <aside className="border-b border-white/80 bg-surface/60 backdrop-blur-xl lg:sticky lg:top-3 lg:m-3 lg:mr-0 lg:h-[calc(100vh-1.5rem)] lg:overflow-y-auto lg:rounded-[28px] lg:border lg:shadow-card">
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
