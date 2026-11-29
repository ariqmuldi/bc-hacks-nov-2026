"use client";

import { Check, Copy, Share2, UserPlus } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Panel } from "@/components/customer/brand";
import { inviteOfferLine, inviteProgressLine, inviteShareText } from "@/components/customer/tap-copy";
import { Button } from "@/components/ui/button";

// Whether this browser has a share sheet never changes while the page is open.
const noSubscription = () => () => {};
const browserCanShare = () => typeof navigator.share === "function";
const serverCanShare = () => false;

type Props = {
  businessName: string;
  url: string;
  friendStamps: number;
  friendStartStamps: number;
  referrerStamps: number;
  friendsJoined: number;
  friendsRewarded: number;
};

/**
 * "Invite a friend" on the member's card (APP-13). The link carries a public invite
 * code, never this card's own link: whoever holds that holds the card.
 */
export function InvitePanel(props: Props) {
  const { businessName, url } = props;
  // navigator.share only exists in the browser, and mostly on phones.
  const canShare = useSyncExternalStore(noSubscription, browserCanShare, serverCanShare);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const progress = inviteProgressLine(props.friendsJoined, props.friendsRewarded);
  const text = inviteShareText(businessName, props.friendStartStamps);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: `Join me at ${businessName}`, text, url });
    } catch (error) {
      // Closing the share sheet isn't a failure; anything else falls back to copying.
      if (error instanceof DOMException && error.name === "AbortError") return;
      await copy();
    }
  };

  return (
    <Panel>
      <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
        <UserPlus className="size-5 text-ink-2" aria-hidden="true" />
        Invite a friend
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        Share your link with someone new to {businessName}.{" "}
        {inviteOfferLine(props.friendStamps, props.referrerStamps)}
      </p>
      <label htmlFor="invite-link" className="sr-only">
        Your invite link
      </label>
      <input
        id="invite-link"
        readOnly
        value={url}
        onFocus={(event) => event.currentTarget.select()}
        className="mt-3 h-10 w-full rounded-xl border border-line bg-sunken px-3 font-mono text-[13px] text-ink-2"
      />
      <div className="mt-3 flex flex-wrap gap-2">
        {canShare ? (
          <Button variant="brand" onClick={share}>
            <Share2 aria-hidden="true" />
            Share invite
          </Button>
        ) : null}
        <Button variant={canShare ? "secondary" : "brand"} onClick={copy}>
          {status === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          {status === "copied" ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p className="mt-2 min-h-5 text-[13px] text-muted" aria-live="polite">
        {status === "failed" ? "Couldn't copy. Press and hold the link above to copy it." : progress}
      </p>
    </Panel>
  );
}
