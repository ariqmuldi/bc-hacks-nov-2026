import { SearchX } from "lucide-react";
import { LOOP_DESIGN, MessageScreen } from "@/components/customer/brand";
import { LinkButton } from "@/components/ui/button";

export default function CardNotFound() {
  return (
    <MessageScreen
      design={LOOP_DESIGN}
      icon={<SearchX aria-hidden="true" />}
      title="We couldn't find this card"
      body={
        <p>
          This link doesn&apos;t match a card. It may have been deleted, or part of the link may be missing. Your
          other cards are still on this phone, and tapping at the counter will bring up the right one.
        </p>
      }
    >
      <LinkButton href="/wallet" variant="secondary" size="lg">
        See my cards
      </LinkButton>
    </MessageScreen>
  );
}
