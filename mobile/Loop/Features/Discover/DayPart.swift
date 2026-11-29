import Foundation

/// Names the part of the day, for the line above Discover's title.
enum DayPart {
    /// "Saturday afternoon".
    static func greeting(for date: Date, calendar: Calendar = .current) -> String {
        let hour = calendar.component(.hour, from: date)
        let part =
            switch hour {
            case 5..<12: "morning"
            case 12..<17: "afternoon"
            case 17..<22: "evening"
            default: "night"
            }
        var style = Date.FormatStyle.dateTime.weekday(.wide)
        style.calendar = calendar
        style.timeZone = calendar.timeZone
        style.locale = calendar.locale ?? .current
        return "\(date.formatted(style)) \(part)"
    }
}
