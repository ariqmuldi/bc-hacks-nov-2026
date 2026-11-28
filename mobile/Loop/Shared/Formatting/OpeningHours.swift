import Foundation

/// Works out whether a business is open and how to describe its hours.
struct OpeningHours: Sendable, Equatable {
    struct Status: Sendable, Equatable {
        let isOpen: Bool
        /// Today's hours, for example `"7:00 AM – 6:00 PM"`, or `"Closed"`.
        let todayText: String
    }

    /// Entries from `BusinessDetail.hours`. `day` is 0 (Sunday) to 6 (Saturday).
    let days: [DayHours]

    /// The status at a moment in time, or `nil` when the business hasn't set any hours.
    func status(at date: Date, calendar: Calendar, locale: Locale) -> Status? {
        guard days.contains(where: { $0.opens != nil && $0.closes != nil }) else { return nil }

        let weekday = calendar.component(.weekday, from: date) - 1
        let minuteOfDay = calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date)
        let today = hours(forDay: weekday)
        let yesterday = hours(forDay: (weekday + 6) % 7)

        var isOpen = false
        if let span = Self.span(for: today) {
            // A closing time at or before the opening time means the business closes after midnight.
            isOpen =
                span.closes > span.opens
                ? (span.opens..<span.closes).contains(minuteOfDay)
                : minuteOfDay >= span.opens
        }
        if !isOpen, let span = Self.span(for: yesterday), span.closes <= span.opens {
            isOpen = minuteOfDay < span.closes
        }
        return Status(isOpen: isOpen, todayText: text(for: today, calendar: calendar, locale: locale))
    }

    /// One day's hours as text, for example `"7:00 AM – 6:00 PM"` or `"Closed"`.
    func text(for day: DayHours?, calendar: Calendar, locale: Locale) -> String {
        guard let span = Self.span(for: day) else { return "Closed" }
        let opens = Self.timeText(minuteOfDay: span.opens, calendar: calendar, locale: locale)
        let closes = Self.timeText(minuteOfDay: span.closes, calendar: calendar, locale: locale)
        return "\(opens) – \(closes)"
    }

    func hours(forDay day: Int) -> DayHours? {
        days.first { $0.day == day }
    }

    /// Minutes after midnight for a 24-hour time such as `"07:30"`.
    static func minuteOfDay(from text: String) -> Int? {
        let parts = text.split(separator: ":")
        guard
            parts.count == 2,
            let hour = Int(parts[0]),
            let minute = Int(parts[1]),
            (0...24).contains(hour),
            (0..<60).contains(minute)
        else {
            return nil
        }
        return hour * 60 + minute
    }

    private static func span(for day: DayHours?) -> (opens: Int, closes: Int)? {
        guard
            let opensText = day?.opens,
            let closesText = day?.closes,
            let opens = minuteOfDay(from: opensText),
            let closes = minuteOfDay(from: closesText)
        else {
            return nil
        }
        return (opens, closes)
    }

    private static func timeText(minuteOfDay: Int, calendar: Calendar, locale: Locale) -> String {
        let startOfDay = calendar.startOfDay(for: Date(timeIntervalSinceReferenceDate: 0))
        let date = calendar.date(byAdding: .minute, value: minuteOfDay, to: startOfDay) ?? startOfDay
        var style = Date.FormatStyle(date: .omitted, time: .shortened)
        style.locale = locale
        style.calendar = calendar
        style.timeZone = calendar.timeZone
        return date.formatted(style)
    }
}
