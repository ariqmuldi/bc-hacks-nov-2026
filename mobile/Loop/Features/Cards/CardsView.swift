import SwiftUI

/// The Cards tab: every loyalty card the user holds, closest to a reward first.
struct CardsView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var router = app.router
        let cards = app.store.cards

        NavigationStack(path: $router.cardsPath) {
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
                            router.selectedTab = .discover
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
            .tabBarClearance()
            .navigationTitle("Cards")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Scan a counter code", systemImage: "qrcode.viewfinder") {
                        router.isShowingScanner = true
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Settings", systemImage: "gearshape") {
                        router.isShowingSettings = true
                    }
                }
            }
            .loopRouteDestinations()
            .dataSourceBanner()
        }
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
    CardsView()
        .environment(AppModel.preview())
}

#Preview("No cards") {
    CardsView()
        .environment(AppModel.preview(hasCards: false))
}
