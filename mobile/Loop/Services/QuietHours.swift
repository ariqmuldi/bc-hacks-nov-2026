import Foundation

/// The overnight window when the app doesn't post nearby alerts.
struct QuietHours: Equatable, Sendable {
    /// Hour of the day (0–23) when quiet hours begin.
    var startHour: Int
    /// Hour of the day (0–23) when quiet hours end.
    var endHour: Int

    /// 9pm to 9am, matching the PRD's default quiet hours.
    static let standard = QuietHours(startHour: 21, endHour: 9)

    func contains(_ date: Date, calendar: Calendar) -> Bool {
        let hour = calendar.component(.hour, from: date)
        if startHour == endHour { return false }
        if startHour < endHour {
            return (startHour..<endHour).contains(hour)
        }
        // The window crosses midnight.
        return hour >= startHour || hour < endHour
    }
}
