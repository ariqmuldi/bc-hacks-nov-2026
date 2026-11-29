"use client";

import { X } from "lucide-react";
import { createContext, use, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonClass } from "./button";
import type { ButtonSize, ButtonVariant } from "./button";

const DialogContext = createContext<{ close: () => void } | null>(null);

/** Lets a form inside a dialog close it, for example after its action succeeds. */
export function useDialog(): { close: () => void } {
  return use(DialogContext) ?? { close: () => {} };
}

type Props = {
  /** Content of the button that opens the dialog. */
  trigger: ReactNode;
  triggerVariant?: ButtonVariant;
  triggerSize?: ButtonSize;
  triggerClassName?: string;
  triggerLabel?: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  size?: "md" | "lg";
};

/** A modal built on the native <dialog>, so focus trapping and Escape work without extra code. */
export function Dialog({
  trigger,
  triggerVariant = "secondary",
  triggerSize = "md",
  triggerClassName,
  triggerLabel,
  title,
  description,
  children,
  size = "md",
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useCallback(() => ref.current?.close(), []);

  return (
    <>
      <button
        type="button"
        aria-label={triggerLabel}
        className={buttonClass(triggerVariant, triggerSize, triggerClassName)}
        onClick={() => ref.current?.showModal()}
      >
        {trigger}
      </button>
      <dialog
        ref={ref}
        className={cn(
          "m-auto w-[calc(100vw-2rem)] rounded-3xl border border-line bg-surface p-0 text-ink shadow-pop",
          "open:animate-rise app:rounded-[26px] app:border-transparent app:bg-surface/95 app:backdrop-blur-xl",
          size === "lg" ? "max-w-2xl" : "max-w-md",
        )}
        onClick={(event) => {
          // A click on the backdrop lands on the dialog element itself.
          if (event.target === ref.current) close();
        }}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {description ? <p className="mt-1 text-[13px] text-muted">{description}</p> : null}
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="-mt-1 -mr-2 flex size-8 items-center justify-center rounded-lg text-muted hover:bg-sunken app:rounded-full app:pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="px-6 pt-4 pb-6">
          <DialogContext value={{ close }}>{children}</DialogContext>
        </div>
      </dialog>
    </>
  );
}
