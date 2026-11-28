import Foundation

/// Remembers when each business last triggered a nearby alert.
struct NearbyAlertHistory: Codable, Equatable, Sendable {
    private(set) var lastAlertByBusinessID: [String: Date] = [:]

    func hasAlerted(businessID: String, onSameDayAs date: Date, calendar: Calendar) -> Bool {
        guard let last = lastAlertByBusinessID[businessID] else { return false }
        return calendar.isDate(last, inSameDayAs: date)
    }

    /// How many businesses have alerted on the given day.
    func alertCount(onSameDayAs date: Date, calendar: Calendar) -> Int {
        lastAlertByBusinessID.values.count { calendar.isDate($0, inSameDayAs: date) }
    }

    mutating func record(businessID: String, at date: Date) {
        lastAlertByBusinessID[businessID] = date
    }

    /// Drops entries that can no longer affect a decision.
    mutating func removeEntries(before date: Date) {
        lastAlertByBusinessID = lastAlertByBusinessID.filter { $0.value >= date }
    }
}
