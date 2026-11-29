import Foundation

/// Builds the Discover feed on the device from the list of businesses and the user's cards.
enum FeedComposer {
    /// The most items a single shelf shows.
    static let shelfLimit = 8
    /// A card is "close to a reward" when this many stamps or fewer are left.
    static let closeToRewardThreshold = 3

    /// Fills in each business's distance from the user. Without a location the server's values are kept.
    static func measuring(_ businesses: [BusinessSummary], from origin: Coordinate?) -> [BusinessSummary] {
        guard let origin else { return businesses }
        return businesses.map { business in
            var business = business
            business.distanceMeters = origin.distance(to: business.coordinate)
            return business
        }
    }

    /// Nearest first. Businesses without a distance come last, in name order.
    static func sortedByDistance(_ businesses: [BusinessSummary]) -> [BusinessSummary] {
        businesses.sorted { first, second in
            switch (first.distanceMeters, second.distanceMeters) {
            case (let firstDistance?, let secondDistance?) where firstDistance != secondDistance:
                return firstDistance < secondDistance
            case (.some, .none):
                return true
            case (.none, .some):
                return false
            default:
                return first.name.localizedCaseInsensitiveCompare(second.name) == .orderedAscending
            }
        }
    }

    /// The shelves for the default feed, in display order. Empty shelves are left out.
    static func sections(
        businesses: [BusinessSummary], cards: [LoyaltyCard], favoriteIDs: Set<String>
    ) -> [FeedSection] {
        let nearestFirst = sortedByDistance(businesses)
        let hasDistances = businesses.contains { $0.distanceMeters != nil }
        var sections: [FeedSection] = []

        let closeCards = CardSorter.closestToRewardFirst(
            cards.filter { $0.hasRewardReady || $0.stampsRemaining <= closeToRewardThreshold })
        if !closeCards.isEmpty {
            sections.append(
                FeedSection(
                    kind: .closeToReward,
                    title: "Close to a reward",
                    subtitle: "A visit or two and it's yours",
                    content: .cards(Array(closeCards.prefix(shelfLimit)))))
        }

        let withOffers = nearestFirst.filter { $0.activeOffer != nil }
        if !withOffers.isEmpty {
            sections.append(
                FeedSection(
                    kind: .offers,
                    title: hasDistances ? "Offers near you" : "Offers on now",
                    subtitle: "Limited-time extras from local spots",
                    content: .businesses(Array(withOffers.prefix(shelfLimit)))))
        }

        let favorites = nearestFirst.filter { favoriteIDs.contains($0.id) }
        if !favorites.isEmpty {
            sections.append(
                FeedSection(
                    kind: .favorites,
                    title: "Your favorites",
                    subtitle: "Places you've saved",
                    content: .businesses(Array(favorites.prefix(shelfLimit)))))
        }

        if !nearestFirst.isEmpty {
            sections.append(
                FeedSection(
                    kind: .nearby,
                    title: hasDistances ? "Nearby" : "On campus",
                    subtitle: hasDistances ? "Closest to you right now" : "Turn on location to sort by distance",
                    content: .businesses(Array(nearestFirst.prefix(shelfLimit)))))
        }

        let newcomers = nearestFirst.filter(\.isNew)
        if !newcomers.isEmpty {
            sections.append(
                FeedSection(
                    kind: .newOnLoop,
                    title: "New on Loop",
                    subtitle: "Just joined the neighbourhood",
                    content: .businesses(Array(newcomers.prefix(shelfLimit)))))
        }

        let popular = businesses.sorted { first, second in
            if first.memberCount != second.memberCount {
                return first.memberCount > second.memberCount
            }
            return first.name.localizedCaseInsensitiveCompare(second.name) == .orderedAscending
        }
        if popular.count > 1 {
            sections.append(
                FeedSection(
                    kind: .popular,
                    title: "Popular on campus",
                    subtitle: "Where the most people collect stamps",
                    content: .businesses(Array(popular.prefix(shelfLimit)))))
        }
        return sections
    }

    /// The categories that have at least one place, in the app's usual category order, for the filter
    /// chips. "Other" goes last so the named ones lead.
    static func categories(in businesses: [BusinessSummary]) -> [BusinessCategory] {
        let present = Set(businesses.map(\.category))
        return BusinessCategory.allCases.filter { $0 != .other && present.contains($0) }
            + (present.contains(.other) ? [.other] : [])
    }

    /// The flat list shown while searching or filtering, nearest first.
    static func results(
        businesses: [BusinessSummary], filter: DiscoverFilter, favoriteIDs: Set<String>
    ) -> [BusinessSummary] {
        let query = filter.trimmedQuery
        let matches = businesses.filter { business in
            if let category = filter.category, business.category != category { return false }
            if filter.isOpenNowOnly, business.isOpenNow != true { return false }
            if filter.hasOfferOnly, business.activeOffer == nil { return false }
            if filter.isFavoritesOnly, !favoriteIDs.contains(business.id) { return false }
            if let limit = filter.distanceLimit {
                guard let distance = business.distanceMeters, distance <= limit.rawValue else { return false }
            }
            return query.isEmpty || matches(business, query: query)
        }
        return sortedByDistance(matches)
    }

    /// Case- and accent-insensitive, so "cafe" finds "Café".
    private static func matches(_ business: BusinessSummary, query: String) -> Bool {
        let fields = [
            business.name, business.tagline, business.category.displayName, business.address,
            business.program.rewardTitle,
        ]
        return fields.contains { field in
            field.range(of: query, options: [.caseInsensitive, .diacriticInsensitive]) != nil
        }
    }
}
