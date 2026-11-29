import Charts
import SwiftUI

/// The Savings tab: what rewards have been worth so far, and an estimate of what more could be saved.
struct SavingsView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var router = app.router
        let savings = app.store.savings ?? .empty
        let estimate = SavingsEstimator.estimate(businesses: app.businesses, cards: app.store.cards, now: .now)

        NavigationStack(path: $router.savingsPath) {
            ScrollView {
                VStack(spacing: 18) {
                    if !app.store.hasLoaded {
                        ProgressView()
                            .padding(.top, 60)
                    } else {
                        SavingsHero(savings: savings)
                        if savings.byBusiness.isEmpty {
                            SavingsEmptyNote()
                        } else {
                            SavingsChart(savings: savings)
                        }
                        if !estimate.suggestions.isEmpty {
                            SavingsEstimateCard(estimate: estimate, currencyCode: savings.currency)
                        }
                    }
                }
                .padding(16)
            }
            .tabBarClearance()
            .background(Color(.systemGroupedBackground))
            .refreshable {
                await app.refresh()
            }
            .navigationTitle("Savings")
            .loopRouteDestinations()
            .dataSourceBanner()
        }
    }
}

/// The headline number with two supporting stats.
private struct SavingsHero: View {
    let savings: Savings

    var body: some View {
        VStack(spacing: 16) {
            VStack(spacing: 4) {
                Text("You've saved")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                Text(MoneyFormatting.text(forCents: savings.totalSavedCents, currencyCode: savings.currency))
                    .font(.system(.largeTitle, design: .rounded, weight: .bold))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                Text("in free rewards with Loop")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)

            HStack(spacing: 12) {
                SavingsStat(
                    title: "This month",
                    value: MoneyFormatting.text(forCents: savings.thisMonthCents, currencyCode: savings.currency),
                    symbolName: "calendar")
                SavingsStat(
                    title: savings.rewardsRedeemed == 1 ? "Reward used" : "Rewards used",
                    value: "\(savings.rewardsRedeemed)",
                    symbolName: "gift.fill")
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity)
        .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 22, style: .continuous))
    }
}

private struct SavingsStat: View {
    let title: String
    let value: String
    let symbolName: String

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: symbolName)
                .foregroundStyle(.tint)
                .frame(width: 34, height: 34)
                .background(.tint.opacity(0.14), in: .circle)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(value)
                    .font(.headline)
                    .monospacedDigit()
                Text(title)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(Color(.tertiarySystemGroupedBackground), in: .rect(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Savings split by business, as horizontal bars.
private struct SavingsChart: View {
    let savings: Savings

    private let rowHeight: CGFloat = 60

    var body: some View {
        SectionCard(title: "Where you've saved") {
            Chart(savings.byBusiness) { share in
                BarMark(
                    x: .value("Saved", Double(share.savedCents) / 100),
                    y: .value("Business", share.businessName),
                    height: .fixed(12)
                )
                .foregroundStyle(.tint)
                .cornerRadius(6)
                .annotation(position: .top, alignment: .leading, spacing: 5) {
                    Text(share.businessName)
                        .font(.subheadline.weight(.medium))
                }
                .annotation(position: .trailing, alignment: .leading, spacing: 8) {
                    Text(MoneyFormatting.text(forCents: share.savedCents, currencyCode: savings.currency))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                }
                .accessibilityLabel(share.businessName)
                .accessibilityValue(accessibilityValue(for: share))
            }
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
            .chartXScale(domain: .automatic(includesZero: true))
            .frame(height: CGFloat(max(savings.byBusiness.count, 1)) * rowHeight)
            // Leaves room for the amount after the longest bar.
            .padding(.trailing, 56)
        }
    }

    private func accessibilityValue(for share: Savings.BusinessShare) -> String {
        let saved = MoneyFormatting.text(forCents: share.savedCents, currencyCode: savings.currency)
        let rewards = share.rewardsRedeemed == 1 ? "1 reward used" : "\(share.rewardsRedeemed) rewards used"
        return "\(saved) saved, \(rewards)"
    }
}

private struct SavingsEmptyNote: View {
    var body: some View {
        SectionCard {
            Label {
                Text("Nothing saved yet. The value of your first free reward will show up here.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            } icon: {
                Image(systemName: "sparkles")
                    .foregroundStyle(.tint)
            }
        }
    }
}

/// A projection of what nearby programs could save the user. Labeled as an estimate everywhere.
private struct SavingsEstimateCard: View {
    let estimate: SavingsEstimator.Estimate
    let currencyCode: String

    var body: some View {
        SectionCard {
            HStack {
                Text("What you could save")
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Text("ESTIMATE")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(.quaternary, in: .capsule)
            }
            Text(headline)
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)

            ForEach(estimate.suggestions) { suggestion in
                NavigationLink(value: Route.business(id: suggestion.business.id)) {
                    HStack(spacing: 12) {
                        BrandLogoView(brand: suggestion.business.brand, size: 44)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(suggestion.business.name)
                                .font(.subheadline.weight(.semibold))
                            Text(suggestion.business.program.summary)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        Text("about \(monthlyText(for: suggestion))/mo")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(.tint)
                    }
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }

            Text(footnote)
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func monthlyText(for suggestion: SavingsEstimator.Suggestion) -> String {
        MoneyFormatting.roundedText(forCents: suggestion.monthlyCents, currencyCode: currencyCode)
    }

    private var headline: String {
        let places = estimate.suggestions.count == 1 ? "this place" : "these \(estimate.suggestions.count) places"
        let amount = MoneyFormatting.roundedText(forCents: estimate.totalMonthlyCents, currencyCode: currencyCode)
        return "Joining \(places) could save you about \(amount) a month."
    }

    private var footnote: String {
        let visits = Int(estimate.visitsPerMonth.rounded())
        return "An estimate, not a promise. It assumes about \(visits) visits a month to each place and "
            + "counts the value of the rewards you'd earn. Your real savings depend on how often you go."
    }
}

#Preview("Savings") {
    SavingsView()
        .environment(AppModel.preview())
}

#Preview("Savings, nothing yet") {
    SavingsView()
        .environment(AppModel.preview(hasCards: false))
}
