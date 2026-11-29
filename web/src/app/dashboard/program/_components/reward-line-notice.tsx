import Link from "next/link";
import { Checkbox } from "@/components/ui/field";

type Props = {
  current: string;
  suggested: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
};

/**
 * Shown in the review step when the reward rules change but the card's reward line is
 * one the owner wrote, so it isn't updated on its own and may now be wrong.
 */
export function RewardLineNotice({ current, suggested, checked, onCheckedChange, disabled }: Props) {
  return (
    <div className="mt-3 rounded-xl border border-warn/25 bg-warn-soft px-3 py-3">
      <p className="text-sm font-semibold text-warn">Check the reward line on the card</p>
      <p className="mt-1 text-[13px] text-ink-2">
        Your card says &ldquo;{current}&rdquo;. You wrote that line yourself, so it won&rsquo;t change with the new
        rules.
      </p>
      <Checkbox
        id="program-update-reward-line"
        className="mt-3"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.target.checked)}
        label={<>Update the reward line to &ldquo;{suggested}&rdquo;</>}
      />
      <p className="mt-1 pl-7 text-[13px] text-muted">
        Or{" "}
        <Link href="/dashboard/card" className="font-medium text-ink underline underline-offset-2">
          write a new one in Card design
        </Link>{" "}
        after saving.
      </p>
    </div>
  );
}
