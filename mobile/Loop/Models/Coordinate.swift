import CoreLocation

/// A latitude and longitude pair that is safe to pass between actors.
struct Coordinate: Codable, Sendable, Hashable {
    let latitude: Double
    let longitude: Double

    /// The campus the demo data is built around (UBC Okanagan, Kelowna). Used when location is off.
    static let campusFallback = Coordinate(latitude: 49.9404, longitude: -119.3966)

    var clLocationCoordinate: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: latitude, longitude: longitude)
    }

    /// Great-circle distance in meters, using the haversine formula.
    func distance(to other: Coordinate) -> Double {
        let earthRadiusMeters = 6_371_000.0
        let startLatitude = latitude * .pi / 180
        let endLatitude = other.latitude * .pi / 180
        let deltaLatitude = (other.latitude - latitude) * .pi / 180
        let deltaLongitude = (other.longitude - longitude) * .pi / 180
        let haversine =
            sin(deltaLatitude / 2) * sin(deltaLatitude / 2)
            + cos(startLatitude) * cos(endLatitude) * sin(deltaLongitude / 2) * sin(deltaLongitude / 2)
        return earthRadiusMeters * 2 * atan2(sqrt(haversine), sqrt(1 - haversine))
    }
}
