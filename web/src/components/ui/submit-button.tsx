"use client";

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { buttonClass } from "./button";
import type { ButtonSize, ButtonVariant } from "./button";

type Props = {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** Shown while the form's action is running. */
  pendingLabel?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
};

/** Submit button that disables itself and shows progress while its form is submitting. */
export function SubmitButton({ children, variant, size, className, pendingLabel, disabled, name, value }: Props) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending || disabled}
      aria-busy={pending}
      className={buttonClass(variant, size, className)}
    >
      {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
