import SwiftUI

/// The home tab: shelves of nearby loyalty programs, with search, categories and filters.
struct DiscoverView: View {
    @Environment(AppModel.self) private var app
    @State private var filter = DiscoverFilter()
    @State private var isShowingFilters = false

    var body: some View {
        @Bindable var router = app.router

        NavigationStack(path: $router.discoverPath) {
            DiscoverFeed(filter: $filter)
                .navigationTitle("Discover")
                .searchable(
                    text: $filter.query,
                    placement: .navigationBarDrawer(displayMode: .always),
                    prompt: "Cafés, bakeries, barbers"
                )
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Filters", systemImage: filterSymbolName) {
                            isShowingFilters = true
                        }
                        .accessibilityValue(filter.activeOptionCount == 0 ? "None" : "\(filter.activeOptionCount) on")
                    }
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Settings", systemImage: "gearshape") {
                            router.isShowingSettings = true
                        }
                    }
                }
                .sheet(isPresented: $isShowingFilters) {
                    DiscoverFilterSheet(filter: $filter, hasLocation: app.location.coordinate != nil)
                }
                .loopRouteDestinations()
                .dataSourceBanner()
        }
    }

    private var filterSymbolName: String {
        filter.activeOptionCount == 0
            ? "line.3.horizontal.decrease.circle" : "line.3.horizontal.decrease.circle.fill"
    }
}

/// The scrolling content of Discover: the feed by default, flat results while searching or filtering.
private struct DiscoverFeed: View {
    @Environment(AppModel.self) private var app
    @Binding var filter: DiscoverFilter

    var body: some View {
        let businesses = app.businesses
        let favoriteIDs = app.preferences.favoriteBusinessIDs

        ScrollView {
            LazyVStack(alignment: .leading, spacing: 24) {
                LocationPromptCard()
                if !businesses.isEmpty {
                    CategoryChipBar(selection: $filter.category, categories: categories(in: businesses))
                }

                if !app.store.hasLoaded {
                    ProgressView("Finding places near you")
                        .frame(maxWidth: .infinity)
                        .padding(.top, 60)
                } else if businesses.isEmpty {
                    DiscoverEmptyState(errorMessage: app.store.errorMessage)
                } else if filter.isActive {
                    DiscoverResults(
                        results: FeedComposer.results(businesses: businesses, filter: filter, favoriteIDs: favoriteIDs),
                        filter: $filter)
                } else {
                    ForEach(
                        FeedComposer.sections(businesses: businesses, cards: app.store.cards, favoriteIDs: favoriteIDs)
                    ) { section in
                        FeedShelf(section: section)
                    }
                    AllPlacesList(businesses: FeedComposer.sortedByDistance(businesses))
                }
            }
            .padding(.vertical, 12)
        }
        .refreshable {
            await app.refresh()
        }
    }

    /// Only the categories that actually have a business, in the catalog's order.
    private func categories(in businesses: [BusinessSummary]) -> [BusinessCategory] {
        let present = Set(businesses.map(\.category))
        return BusinessCategory.allCases.filter(present.contains)
    }
}

/// Every business in one vertical list, at the bottom of the feed.
private struct AllPlacesList: View {
    let businesses: [BusinessSummary]

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            SectionHeader(title: "All places", subtitle: "\(businesses.count) loyalty programs on Loop")
                .padding(.bottom, 8)
            ForEach(businesses) { business in
                NavigationLink(value: Route.business(id: business.id)) {
                    BusinessRow(business: business)
                        .padding(.vertical, 8)
                }
                .buttonStyle(.plain)
                if business.id != businesses.last?.id {
                    Divider()
                        .padding(.leading, 66)
                }
            }
        }
        .padding(.horizontal, 20)
    }
}

/// The flat list shown while searching or filtering.
private struct DiscoverResults: View {
    let results: [BusinessSummary]
    @Binding var filter: DiscoverFilter

    var body: some View {
        if results.isEmpty {
            if filter.trimmedQuery.isEmpty {
                ContentUnavailableView {
                    Label("No places match", systemImage: "line.3.horizontal.decrease.circle")
                } description: {
                    Text("Try a different category or turn off a filter.")
                } actions: {
                    Button("Clear filters") {
                        filter = DiscoverFilter()
                    }
                }
            } else {
                ContentUnavailableView.search(text: filter.trimmedQuery)
            }
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Text(results.count == 1 ? "1 place" : "\(results.count) places")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                ForEach(results) { business in
                    NavigationLink(value: Route.business(id: business.id)) {
                        BusinessRow(business: business)
                            .padding(.vertical, 8)
                    }
                    .buttonStyle(.plain)
                    if business.id != results.last?.id {
                        Divider()
                            .padding(.leading, 66)
                    }
                }
            }
            .padding(.horizontal, 20)
        }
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
        .environment(AppModel.preview())
}

#Preview("Discover, sample data") {
    DiscoverView()
        .environment(AppModel.preview(source: .sample))
}
