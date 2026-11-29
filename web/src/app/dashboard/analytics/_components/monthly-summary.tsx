import { Card, CardHeader } from "@/components/ui/card";
import { relativeChange } from "@/lib/domain/stats";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import type { MonthSummary } from "@/lib/services/analytics";

function change(current: number, previous: number | undefined): string | null {
  if (previous === undefined) return null;
  const ratio = relativeChange(current, previous);
  if (ratio === null) return null;
  if (Math.abs(ratio) < 0.005) return "no change";
  return `${ratio > 0 ? "+" : ""}${formatPercent(ratio, 0)}`;
}

/** Month-by-month totals (DASH-12). The current month is partial, so it isn't compared. */
export function MonthlySummary({ months }: { months: MonthSummary[] }) {
  return (
    <Card>
      <CardHeader
        title="Monthly summary"
        description="Member visits and revenue by calendar month. Changes compare each full month with the one before it."
      />
      <div className="mt-3 overflow-x-auto border-t border-line">
        <table className="w-full min-w-[640px] text-left text-[13px]">
          <thead className="bg-sunken text-muted">
            <tr>
              <th scope="col" className="px-5 py-2 font-medium">
                Month
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Visits
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                New members
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Member revenue
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Rewards redeemed
              </th>
              <th scope="col" className="px-5 py-2 text-right font-medium">
                Reward cost
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((month, index) => {
              const isCurrent = index === 0;
              const previous = months[index + 1];
              // Months with nothing in them aren't worth a row.
              if (!month.visits && !month.newMembers && !month.revenueCents && !month.rewardsRedeemed) return null;
              const visitsChange = isCurrent ? null : change(month.visits, previous?.visits);
              const revenueChange = isCurrent ? null : change(month.revenueCents, previous?.revenueCents);
              return (
                <tr key={month.key} className="border-t border-line">
                  <th scope="row" className="px-5 py-2.5 font-medium whitespace-nowrap text-ink">
                    {month.label}
                    {isCurrent ? <span className="ml-1.5 font-normal text-muted">so far</span> : null}
                  </th>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatNumber(month.visits)}
                    {visitsChange ? <span className="ml-1.5 text-muted">{visitsChange}</span> : null}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(month.newMembers)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatMoney(month.revenueCents)}
                    {revenueChange ? <span className="ml-1.5 text-muted">{revenueChange}</span> : null}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatNumber(month.rewardsRedeemed)}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{formatMoney(month.rewardCostCents)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
