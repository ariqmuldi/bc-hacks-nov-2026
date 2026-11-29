import { Badge } from "@/components/ui/badge";
import type { IntegrationStatus } from "@/lib/env";

type Props = { integrations: IntegrationStatus[] };

/** What is wired to a real service on this server, and what is running on a local stand-in. */
export function Connections({ integrations }: Props) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {integrations.map((integration) => (
        <li key={integration.key} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-ink">{integration.label}</p>
            <Badge tone={integration.live ? "dark" : "outline"}>{integration.live ? "Live" : "Stand-in"}</Badge>
          </div>
          <p className="text-[13px] leading-snug text-muted">{integration.detail}</p>
        </li>
      ))}
    </ul>
  );
}
