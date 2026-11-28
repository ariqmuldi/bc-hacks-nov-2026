import Foundation

/// Groups and counts messages for the inbox.
enum InboxComposer {
    enum Filter: String, CaseIterable, Identifiable, Sendable {
        case all
        case offers
        case updates

        var id: String { rawValue }

        var title: String {
            switch self {
            case .all: "All"
            case .offers: "Offers"
            case .updates: "Updates"
            }
        }

        func includes(_ message: LoopMessage) -> Bool {
            switch self {
            case .all: true
            case .offers: message.kind == .marketing
            case .updates: message.kind == .transactional
            }
        }
    }

    struct DaySection: Identifiable, Equatable, Sendable {
        /// The start of the day the messages were sent on.
        let day: Date
        let messages: [LoopMessage]

        var id: Date { day }
    }

    /// Messages newer than the last time the inbox was opened. Before the first open, the past day counts.
    static func unreadCount(in messages: [LoopMessage], lastRead: Date?, now: Date) -> Int {
        let cutoff = lastRead ?? now.addingTimeInterval(-86_400)
        return messages.count { $0.sentAt > cutoff }
    }

    /// Messages grouped by the day they were sent, newest day first and newest message first.
    static func sections(for messages: [LoopMessage], filter: Filter, calendar: Calendar) -> [DaySection] {
        let included = messages.filter(filter.includes).sorted { $0.sentAt > $1.sentAt }
        let grouped = Dictionary(grouping: included) { calendar.startOfDay(for: $0.sentAt) }
        return grouped.keys.sorted(by: >).map { day in
            DaySection(day: day, messages: grouped[day] ?? [])
        }
    }

    /// "Today", "Yesterday", a weekday name within the past week, otherwise a short date.
    static func title(forDay day: Date, now: Date, calendar: Calendar, locale: Locale) -> String {
        if calendar.isDate(day, inSameDayAs: now) {
            return "Today"
        }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now),
            calendar.isDate(day, inSameDayAs: yesterday)
        {
            return "Yesterday"
        }
        var style = Date.FormatStyle()
        style.locale = locale
        style.calendar = calendar
        style.timeZone = calendar.timeZone
        let daysAgo = calendar.dateComponents([.day], from: day, to: calendar.startOfDay(for: now)).day ?? 0
        if (2..<7).contains(daysAgo) {
            return day.formatted(style.weekday(.wide))
        }
        return day.formatted(style.month(.abbreviated).day())
    }
}
