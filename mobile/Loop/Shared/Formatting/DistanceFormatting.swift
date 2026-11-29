import Foundation

/// Turns distances in meters into short, friendly text.
enum DistanceFormatting {
    /// Typical walking pace, in meters per minute.
    static let walkingMetersPerMinute = 80.0

    /// For example `"240 m"` or `"1.2 km"`, or feet and miles where those are used on the road.
    static func text(forMeters meters: Double, locale: Locale = .current) -> String {
        let meters = max(meters, 0)

        if usesMiles(locale) {
            let feet = ((meters * 3.28084) / 50).rounded() * 50
            if feet < 1000 {
                return "\(Int(feet)) ft"
            }
            return "\(decimalText(meters / 1609.344, locale: locale)) mi"
        }
        let roundedMeters = (meters / 10).rounded() * 10
        if roundedMeters < 1000 {
            return "\(Int(roundedMeters)) m"
        }
        return "\(decimalText(meters / 1000, locale: locale)) km"
    }

    /// One decimal place for short distances, none once the number is large enough not to need it.
    private static func decimalText(_ value: Double, locale: Locale) -> String {
        value.formatted(.number.precision(.fractionLength(value >= 100 ? 0 : 1)).locale(locale))
    }

    /// For example `"3 min walk"`. Anything under a minute is `"1 min walk"`.
    static func walkingText(forMeters meters: Double) -> String {
        let minutes = max(Int((max(meters, 0) / walkingMetersPerMinute).rounded(.up)), 1)
        return "\(minutes) min walk"
    }

    private static func usesMiles(_ locale: Locale) -> Bool {
        locale.measurementSystem == .us || locale.measurementSystem == .uk
    }
}
