import Foundation

/// The rules that keep nearby alerts from becoming spam.
///
/// An alert is only delivered when the feature is on, it's outside quiet hours, the user isn't
/// already looking at the app, that business hasn't alerted today, and the daily cap isn't used up.
struct NearbyAlertPolicy: Equatable, Sendable {
    enum Decision: Equatable, Sendable {
        case deliver
        case suppress(Reason)
    }

    enum Reason: Equatable, Sendable {
        case disabled
        case appInUse
        case quietHours
        case alreadyAlertedToday
        case dailyLimitReached
    }

    var quietHours = QuietHours.standard
    /// The most nearby alerts the app posts in one day, across all businesses.
    var dailyLimit = 3

    func decision(
        forBusinessID businessID: String,
        at date: Date,
        history: NearbyAlertHistory,
        calendar: Calendar,
        isEnabled: Bool,
        isAppActive: Bool
    ) -> Decision {
        guard isEnabled else { return .suppress(.disabled) }
        guard !isAppActive else { return .suppress(.appInUse) }
        guard !quietHours.contains(date, calendar: calendar) else { return .suppress(.quietHours) }
        guard !history.hasAlerted(businessID: businessID, onSameDayAs: date, calendar: calendar) else {
            return .suppress(.alreadyAlertedToday)
        }
        guard history.alertCount(onSameDayAs: date, calendar: calendar) < dailyLimit else {
            return .suppress(.dailyLimitReached)
        }
        return .deliver
    }
}
