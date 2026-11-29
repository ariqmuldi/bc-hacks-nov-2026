import SwiftUI

/// The home tab: today's deals as a swipeable carousel over the photo's own colours,
/// the reward that's ready, and every place nearby.
struct DiscoverView: View {
    @Environment(AppModel.self) private var app
    @State private var focusedPickID: String?

    var body: some View {
        @Bindable var router = app.router
        let picks = DealPicker.picks(businesses: app.businesses, cards: app.store.cards, now: .now)
        let focused = picks.first { $0.id == focusedPickID } ?? picks.first

        NavigationStack(path: $router.discoverPath) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    DiscoverHeader()
                        .padding(.horizontal, 20)

                    if !app.store.hasLoaded {
                        ProgressView("Finding deals near you")
                            .frame(maxWidth: .infinity)
                            .padding(.top, 80)
                    } else if app.businesses.isEmpty {
                        DiscoverEmptyState(errorMessage: app.store.errorMessage)
                    } else {
                        if !picks.isEmpty {
                            DealCarousel(picks: picks, focusedID: $focusedPickID)
                                .padding(.top, 14)
                        }
                        VStack(spacing: 0) {
                            if let card = app.store.cards.first(where: \.hasRewardReady) {
                                ReadyRewardRow(card: card)
                                    .padding(.top, 14)
                            }
                            NearbySection(businesses: FeedComposer.sortedByDistance(app.businesses))
                                .padding(.top, 24)
                            InviteRow()
                                .padding(.top, 10)
                        }
                        .padding(.horizontal, 20)
                    }
                }
                .padding(.top, 8)
                .padding(.bottom, 24)
            }
            .scrollIndicators(.hidden)
            .tabBarClearance()
            .background {
                AmbientBackground(business: focused?.business)
            }
            .refreshable {
                await app.refresh()
            }
            .toolbarVisibility(.hidden, for: .navigationBar)
            .loopRouteDestinations()
            .dataSourceBanner()
        }
    }
}

/// The day, the title, what you've saved, and your account menu.
private struct DiscoverHeader: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let savings = app.store.savings ?? .empty
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 1) {
                Text(DayPart.greeting(for: .now))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                Text("Today")
                    .font(.title.weight(.medium))
                    .accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 8)
            Button {
                app.router.selectedTab = .savings
            } label: {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text(MoneyFormatting.text(forCents: savings.totalSavedCents, currencyCode: savings.currency))
                        .font(.callout.weight(.medium))
                        .monospacedDigit()
                    Text("saved")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .padding(.horizontal, 14)
                .frame(minHeight: 38)
                .glassSurface(interactive: true)
            }
            .buttonStyle(.plain)
            .accessibilityHint("Shows your savings")
            AccountMenu()
        }
    }
}

/// Your avatar, with the screens that aren't on the tab bar.
private struct AccountMenu: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let unread = app.unreadMessageCount
        Menu {
            Button("My cards", systemImage: "wallet.pass") {
                app.router.selectedTab = .cards
            }
            Button(unread > 0 ? "Inbox (\(unread) new)" : "Inbox", systemImage: "bell") {
                app.router.selectedTab = .inbox
            }
            Button("Settings", systemImage: "gearshape") {
                app.router.isShowingSettings = true
            }
        } label: {
            FriendAvatar(friend: SampleSocial.you, size: 38)
                .shadow(color: .black.opacity(0.15), radius: 6, y: 3)
                .overlay(alignment: .topTrailing) {
                    if unread > 0 {
                        Circle()
                            .fill(.red)
                            .frame(width: 10, height: 10)
                            .overlay(Circle().strokeBorder(.white, lineWidth: 2))
                    }
                }
        }
        .accessibilityLabel(unread > 0 ? "Account, \(unread) unread messages" : "Account")
    }
}

/// Shown when there are no businesses at all, with the reason when one is known.
private struct DiscoverEmptyState: View {
    @Environment(AppModel.self) private var app
    let errorMessage: String?

    var body: some View {
        ContentUnavailableView {
            Label(
                errorMessage == nil ? "No places yet" : "Couldn't load places",
                systemImage: errorMessage == nil ? "storefront" : "exclamationmark.triangle")
        } description: {
            Text(errorMessage ?? "Businesses near you will show up here as they join Loop.")
        } actions: {
            Button("Try again") {
                Task {
                    await app.refresh()
                }
            }
        }
        .padding(.top, 40)
    }
}

#Preview("Discover") {
    DiscoverView()
        .environment(AppModel.preview(source: .sample))
}

#Preview("Discover, live") {
    DiscoverView()
        .environment(AppModel.preview())
}
