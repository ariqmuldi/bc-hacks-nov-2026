import { Ellipsis } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClass } from "./button";
import type { ButtonSize } from "./button";

type Props = {
  label: string;
  size?: ButtonSize;
  children: ReactNode;
};

/** A "..." button that reveals rarely used actions. Built on <details>, so it works from the keyboard. */
export function MoreMenu({ label, size = "md", children }: Props) {
  // shortcut: stays open until toggled again; use the popover API if outside-click closing is needed.
  return (
    <details className="relative">
      <summary aria-label={label} className={buttonClass("secondary", size, "cursor-pointer list-none")}>
        <Ellipsis aria-hidden="true" />
      </summary>
      <div className="absolute right-0 z-10 mt-1 flex min-w-40 flex-col items-stretch gap-1 rounded-xl border border-line bg-surface p-2 shadow-card app:rounded-2xl app:bg-surface/90 app:shadow-pop app:backdrop-blur-xl">
        {children}
      </div>
    </details>
  );
}
