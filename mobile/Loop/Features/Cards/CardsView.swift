import SwiftUI

/// My cards, opened from Discover's account menu: every loyalty card the user holds, closest to a
/// reward first.
struct CardsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let cards = app.store.cards

        Group {
            if !app.store.hasLoaded {
                ProgressView()
            } else if cards.isEmpty {
                ContentUnavailableView {
                    Label("No cards yet", systemImage: "wallet.pass")
                } description: {
                    Text("Join a loyalty program and its card will show up here.")
                } actions: {
                    Button("Find places nearby") {
                        dismiss()
                    }
                    .buttonStyle(.borderedProminent)
                }
            } else {
                ScrollView {
                    LazyVStack(spacing: 18) {
                        CardsSummary(cards: cards)
                        ForEach(cards) { card in
                            NavigationLink(value: Route.card(id: card.id)) {
                                LoyaltyCardView(card: card)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(16)
                }
                .refreshable {
                    await app.refresh()
                }
            }
        }
        .navigationTitle("Cards")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Settings", systemImage: "gearshape") {
                    app.router.isShowingSettings = true
                }
            }
        }
        .dataSourceBanner()
    }
}

/// "3 cards · 1 reward ready", above the stack of cards.
private struct CardsSummary: View {
    let cards: [LoyaltyCard]

    var body: some View {
        let rewards = cards.reduce(0) { $0 + $1.rewardsAvailable }

        HStack(spacing: 6) {
            Text(cards.count == 1 ? "1 card" : "\(cards.count) cards")
            if rewards > 0 {
                Text("·")
                    .accessibilityHidden(true)
                Label(rewards == 1 ? "1 reward ready" : "\(rewards) rewards ready", systemImage: "gift.fill")
                    .foregroundStyle(.green)
            }
            Spacer()
        }
        .font(.subheadline.weight(.medium))
        .foregroundStyle(.secondary)
        .accessibilityElement(children: .combine)
    }
}

#Preview("Cards") {
    NavigationStack {
        CardsView()
            .loopRouteDestinations()
    }
    .environment(AppModel.preview())
}

#Preview("No cards") {
    NavigationStack {
        CardsView()
    }
    .environment(AppModel.preview(hasCards: false))
}
