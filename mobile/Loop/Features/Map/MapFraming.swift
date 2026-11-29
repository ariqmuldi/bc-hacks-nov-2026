import Foundation

/// Decides where the map opens.
enum MapFraming {
    /// If nothing is within this distance of the user, showing their position would be an empty map.
    static let maximumDistanceToNearestMeters = 5_000.0
    /// The width and height of the area the map opens on.
    static let spanMeters = 1_500.0

    /// Centers on the user when there are businesses around them, then on the demo campus,
    /// and otherwise on the middle of wherever the businesses are.
    static func center(user: Coordinate?, businesses: [BusinessSummary]) -> Coordinate {
        for candidate in [user, Coordinate.campusFallback].compactMap({ $0 }) {
            if businesses.isEmpty || isNearAny(candidate, of: businesses) {
                return candidate
            }
        }
        let latitude = businesses.reduce(0) { $0 + $1.latitude } / Double(businesses.count)
        let longitude = businesses.reduce(0) { $0 + $1.longitude } / Double(businesses.count)
        return Coordinate(latitude: latitude, longitude: longitude)
    }

    private static func isNearAny(_ coordinate: Coordinate, of businesses: [BusinessSummary]) -> Bool {
        businesses.contains { coordinate.distance(to: $0.coordinate) <= maximumDistanceToNearestMeters }
    }
}
