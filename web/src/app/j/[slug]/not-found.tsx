import { Store } from "lucide-react";
import { LOOP_DESIGN, MessageScreen } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";

export default function JoinNotFound() {
  return (
    <MessageScreen
      design={LOOP_DESIGN}
      icon={<Store aria-hidden="true" />}
      title="We couldn't find this program"
      body={
        <p>
          The code you scanned doesn&apos;t match a business on Loop. It may have moved or closed its program.
          Ask at the counter for their current code.
        </p>
      }
    >
      <LinkButton href="/wallet" variant="secondary" size="lg">
        See my cards
      </LinkButton>
      <LinkButton href="/app" variant="ghost" size="lg">
        Find rewards near you
      </LinkButton>
    </MessageScreen>
  );
}
