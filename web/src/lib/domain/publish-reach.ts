import { pluralize } from "@/lib/format";

export type PublishReach = {
  appleWallet: number;
  /** Cards whose customer chose "Add to Google Wallet", or null when Google Wallet isn't set up. */
  googleWallet: number | null;
};

/**
 * What a design publish updates, in the words shown next to the Publish button.
 * Google doesn't confirm that a save finished, so its count is an upper bound.
 */
export function publishReachText({ appleWallet, googleWallet }: PublishReach): string {
  const google = googleWallet ?? 0;
  const parts: string[] = [];
  if (appleWallet > 0) parts.push(`${pluralize(appleWallet, "card")} in Apple Wallet`);
  if (google > 0) {
    parts.push(parts.length > 0 ? `up to ${google.toLocaleString("en-CA")} in Google Wallet` : `up to ${pluralize(google, "card")} in Google Wallet`);
  }
  const web = "Web and app cards show the new design right away.";
  if (parts.length === 0) return `No cards are in a wallet yet. ${web}`;
  return `Updates ${parts.join(" and ")} quietly, with no notification. ${web}`;
}
