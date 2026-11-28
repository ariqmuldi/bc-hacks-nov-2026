import { Nfc } from "lucide-react";
import { LOOP_DESIGN, MessageScreen } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";

export default function TapNotFound() {
  return (
    <MessageScreen
      design={LOOP_DESIGN}
      icon={<Nfc aria-hidden="true" />}
      title="We don't recognize this tap"
      body={
        <p>
          This tap key isn&apos;t registered with Loop anymore. Ask the team at the counter to tap your phone
          again, or to scan your card instead. Your stamps are safe.
        </p>
      }
    >
      <LinkButton href="/wallet" variant="secondary" size="lg">
        See my cards
      </LinkButton>
    </MessageScreen>
  );
}
