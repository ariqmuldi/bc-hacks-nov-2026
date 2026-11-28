"use client";

import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";
import { buttonClass } from "./button";

type Props = Omit<ComponentProps<"button">, "type"> & {
  variant?: "primary" | "accent" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  /** Shown instead of the children while the form is submitting. */
  pendingLabel?: ReactNode;
};

/** A submit button that disables itself and shows a spinner while its form's action runs. */
export function SubmitButton({ variant, size, className, children, pendingLabel, disabled, ...props }: Props) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={buttonClass(variant, size, className)}
      disabled={pending || disabled}
      aria-busy={pending}
      {...props}
    >
      {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
