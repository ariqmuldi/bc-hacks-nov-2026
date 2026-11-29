import Foundation

/// The short name for where the user is, like the place name Weather and Maps show for "My Location".
enum AreaName {
    /// How far the user has to move before the name is looked up again.
    static let refreshDistanceMeters: Double = 500

    /// The most specific name that's still a place people recognise: the neighbourhood, then the city,
    /// then the province or state.
    static func best(subLocality: String?, locality: String?, administrativeArea: String?) -> String? {
        [subLocality, locality, administrativeArea]
            .lazy
            .compactMap { $0?.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { !$0.isEmpty && !looksLikeARoad($0) }
    }

    /// Words that only name roads. Apple's geocoder sometimes uses a road as the neighbourhood
    /// (on the UBC Okanagan campus it says "Highway 97"), which makes a poor heading.
    private static let roadWords: Set<String> = ["highway", "hwy", "freeway", "expressway", "motorway", "route"]

    /// Whether a name is a road rather than a neighbourhood: it mentions a highway or route,
    /// or it's only a number.
    private static func looksLikeARoad(_ name: String) -> Bool {
        let words = name.lowercased().split { !$0.isLetter && !$0.isNumber }
        guard !words.isEmpty else { return false }
        if words.allSatisfy({ $0.allSatisfy(\.isNumber) }) { return true }
        return words.contains { roadWords.contains(String($0)) }
    }

    /// Whether the user has moved far enough from the last lookup to need a new name.
    static func needsRefresh(lastLookup: Coordinate?, current: Coordinate) -> Bool {
        guard let lastLookup else { return true }
        return lastLookup.distance(to: current) >= refreshDistanceMeters
    }
}
