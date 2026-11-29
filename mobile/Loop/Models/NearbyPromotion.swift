import Foundation

/// A promotion that fires when the user walks into one of the spots a business picked on the map,
/// as defined by `NearbyPromotion` in docs/api.md.
///
/// The app watches the spots itself and only tells the server which promotion fired, never where
/// the user is.
struct NearbyPromotion: Codable, Sendable, Hashable, Identifiable {
    /// One circle on the map.
    struct Spot: Codable, Sendable, Hashable, Identifiable {
        let id: String
        let latitude: Double
        let longitude: Double
        let radiusMeters: Double

        var coordinate: Coordinate {
            Coordinate(latitude: latitude, longitude: longitude)
        }

        /// Whether iOS can watch this circle: a real coordinate and a positive radius.
        var isWatchable: Bool {
            latitude.isFinite && longitude.isFinite && radiusMeters.isFinite
                && (-90...90).contains(latitude) && (-180...180).contains(longitude) && radiusMeters > 0
        }
    }

    /// When the promotion runs, in the business's time zone.
    struct ActiveHours: Codable, Sendable, Hashable {
        /// `0` (Sunday) to `6` (Saturday), in `timeZone`.
        let weekdays: [Int]
        /// The first whole hour the promotion runs, `0` to `23`.
        let startHour: Int
        /// The hour it stops, exclusive. `24` means midnight.
        let endHour: Int
        /// An IANA identifier such as `America/Vancouver`.
        let timeZone: String

        /// Whether the promotion can fire at all. A window with no days or no hours never can.
        var isEverActive: Bool {
            !weekdays.isEmpty && startHour != endHour
        }

        /// Whether `date` falls inside the window, read in the promotion's own time zone.
        ///
        /// Matches the server's rule: a window whose end is before its start runs past midnight.
        /// When the time zone isn't one this device knows, this answers `true` and leaves the
        /// decision to the server, which checks the hours again.
        func contains(_ date: Date) -> Bool {
            guard let zone = TimeZone(identifier: timeZone) else { return true }
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = zone
            let weekday = calendar.component(.weekday, from: date) - 1
            let hour = calendar.component(.hour, from: date)
            guard weekdays.contains(weekday) else { return false }
            if startHour == endHour { return false }
            if startHour < endHour {
                return hour >= startHour && hour < endHour
            }
            return hour >= startHour || hour < endHour
        }
    }

    let id: String
    let spots: [Spot]
    /// `nil` when the promotion runs at any time.
    let activeHours: ActiveHours?
}
