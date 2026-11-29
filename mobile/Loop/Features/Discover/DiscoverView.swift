import SwiftUI

/// The home tab: today's deals as a swipeable carousel over the photo's own colours,
/// the reward that's ready, and every place nearby.
struct DiscoverView: View {
    @Environment(AppModel.self) private var app
    @State private var focusedPickID: String?
    @State private var scrollProgress = 0.0

    var body: some View {
        @Bindable var router = app.router
        let picks = DealPicker.picks(businesses: app.businesses, cards: app.store.cards, now: .now)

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
                            DealCarousel(picks: picks, focusedID: $focusedPickID, progress: $scrollProgress)
                                .padding(.top, 14)
                        }
                        VStack(spacing: 0) {
                            if let card = app.store.cards.first(where: \.hasRewardReady) {
                                ReadyRewardCard(card: card)
                                    .padding(.top, 18)
                            }
                            InviteRow()
                                .padding(.top, 12)
                            NearbySection(businesses: FeedComposer.sortedByDistance(app.businesses))
                                .padding(.top, 26)
                        }
                        .padding(.horizontal, 20)
                    }
                }
                .padding(.top, 8)
                .padding(.bottom, 24)
                .background(alignment: .top) {
                    // Behind the header and the deals only. It reaches up under the status bar and the
                    // pull-to-refresh space, and fades out just below the cards.
                    if app.store.hasLoaded && !picks.isEmpty {
                        CarouselGlow(businesses: picks.map(\.business), progress: scrollProgress)
                            .frame(height: 820)
                            .offset(y: -340)
                    }
                }
            }
            .scrollIndicators(.hidden)
            .tabBarClearance()
            .background(Color(.systemBackground))
            .refreshable {
                await app.refresh()
            }
            .toolbarVisibility(.hidden, for: .navigationBar)
            .loopRouteDestinations()
            .dataSourceBanner()
        }
    }
}

/// The time of day, where you are, what you've saved, and your account menu.
private struct DiscoverHeader: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let savings = app.store.savings ?? .empty
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 1) {
                Text(DayPart.greeting(for: .now))
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                LocationTitle()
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

/// Where you are, as the page's title. It opens the map, or asks for location when it's off.
private struct LocationTitle: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    var body: some View {
        let location = app.location
        Button {
            switch location.authorization {
            case .whenInUse, .always:
                app.router.selectedTab = .map
            case .notDetermined:
                app.requestLocationAccess()
            case .denied:
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    openURL(url)
                }
            }
        } label: {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Image(systemName: symbol(for: location.authorization))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(location.authorization.isAuthorized ? Color(.systemBlue) : Color.secondary)
                Text(title(for: location))
                    .font(.title.weight(.medium))
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                    .contentTransition(.opacity)
            }
            .animation(.easeOut(duration: 0.25), value: location.areaName)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isHeader)
        .accessibilityLabel(accessibilityLabel(for: location))
        .accessibilityHint(location.authorization.isAuthorized ? "Opens the map" : "")
    }

    private func title(for location: LocationService) -> String {
        switch location.authorization {
        case .whenInUse, .always: location.areaName ?? "Locating…"
        case .notDetermined: "Set your location"
        case .denied: "Location off"
        }
    }

    private func symbol(for authorization: LocationAuthorization) -> String {
        switch authorization {
        case .whenInUse, .always: "location.fill"
        case .notDetermined: "location"
        case .denied: "location.slash"
        }
    }

    private func accessibilityLabel(for location: LocationService) -> String {
        if location.authorization.isAuthorized, let name = location.areaName {
            return "You're in \(name)"
        }
        return title(for: location)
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
