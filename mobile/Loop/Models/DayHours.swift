/// Opening hours for one day of the week.
struct DayHours: Codable, Sendable, Hashable {
    /// `0` (Sunday) to `6` (Saturday).
    let day: Int
    /// 24-hour local time such as `"07:00"`, or `nil` when the business is closed that day.
    let opens: String?
    let closes: String?
}
