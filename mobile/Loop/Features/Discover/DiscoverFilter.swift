import Foundation

/// What the user has typed or switched on to narrow the Discover list.
struct DiscoverFilter: Equatable, Sendable {
    enum DistanceLimit: Double, CaseIterable, Identifiable, Sendable {
        case fiveHundredMeters = 500
        case oneKilometer = 1000
        case twoKilometers = 2000

        var id: Double { rawValue }

        var title: String {
            "Within \(DistanceFormatting.text(forMeters: rawValue))"
        }
    }

    var query = ""
    var category: BusinessCategory?
    var isOpenNowOnly = false
    var hasOfferOnly = false
    var isFavoritesOnly = false
    var distanceLimit: DistanceLimit?

    var trimmedQuery: String {
        query.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// How many of the switches in the filter sheet are on.
    var activeOptionCount: Int {
        [isOpenNowOnly, hasOfferOnly, isFavoritesOnly, distanceLimit != nil].count { $0 }
    }

    /// Whether anything narrows the list. When it does, Discover shows flat results instead of the feed.
    var isActive: Bool {
        !trimmedQuery.isEmpty || category != nil || activeOptionCount > 0
    }

    mutating func clearOptions() {
        isOpenNowOnly = false
        hasOfferOnly = false
        isFavoritesOnly = false
        distanceLimit = nil
    }
}
