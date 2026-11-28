import { Store } from "lucide-react";
import { LOOP_DESIGN, MessageScreen } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";

export default function PosterNotFound() {
  return (
    <MessageScreen
      design={LOOP_DESIGN}
      icon={<Store aria-hidden="true" />}
      title="No poster for this address"
      body={
        <p>
          We couldn&apos;t find a business with this address. Open the poster again from your dashboard, where the
          link always matches your current business name.
        </p>
      }
    >
      <LinkButton href="/dashboard/tap-keys" variant="secondary" size="lg">
        Go to my dashboard
      </LinkButton>
    </MessageScreen>
  );
}
