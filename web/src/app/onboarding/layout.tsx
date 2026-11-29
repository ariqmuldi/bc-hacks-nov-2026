import { signOut } from "@/app/(auth)/sign-in/actions";
import { Wordmark } from "@/components/wordmark";

export default function OnboardingLayout({ children }: LayoutProps<"/onboarding">) {
  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-2xl items-center justify-between px-5 py-5">
        <Wordmark />
        <form action={signOut}>
          <button
            type="submit"
            className="rounded-full px-3 py-1.5 text-sm font-medium text-ink-soft transition-colors hover:bg-wash hover:text-ink"
          >
            Sign out
          </button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pt-4 pb-20">{children}</main>
    </div>
  );
}
