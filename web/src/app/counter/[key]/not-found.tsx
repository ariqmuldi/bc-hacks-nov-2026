import { Nfc } from "lucide-react";
import { LOOP_DESIGN, MessageScreen } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";

export default function CounterNotFound() {
  return (
    <MessageScreen
      design={LOOP_DESIGN}
      icon={<Nfc aria-hidden="true" />}
      title="This tap key doesn't exist"
      body={
        <p>
          The counter display link points at a tap key that was deleted. Open the display again from your
          dashboard under Tap keys.
        </p>
      }
    >
      <LinkButton href="/dashboard/tap-keys" variant="secondary" size="lg">
        Open tap keys
      </LinkButton>
    </MessageScreen>
  );
}
