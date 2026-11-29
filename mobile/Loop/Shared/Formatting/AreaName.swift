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
            .first { !$0.isEmpty }
    }

    /// Whether the user has moved far enough from the last lookup to need a new name.
    static func needsRefresh(lastLookup: Coordinate?, current: Coordinate) -> Bool {
        guard let lastLookup else { return true }
        return lastLookup.distance(to: current) >= refreshDistanceMeters
    }
}
