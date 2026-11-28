import Foundation
import Testing

@testable import Loop

struct InboxComposerTests {
    private let calendar = TestData.vancouverCalendar
    private let now = TestData.vancouverTime(hour: 15)

    @Test func countsMessagesSinceTheInboxWasLastOpened() {
        let messages = [
            TestData.message(id: "new", sentAt: now.addingTimeInterval(-60)),
            TestData.message(id: "old", sentAt: now.addingTimeInterval(-3 * 3600)),
        ]
        let lastRead = now.addingTimeInterval(-3600)
        #expect(InboxComposer.unreadCount(in: messages, lastRead: lastRead, now: now) == 1)
        #expect(InboxComposer.unreadCount(in: messages, lastRead: now, now: now) == 0)
    }

    @Test func beforeTheFirstOpenOnlyThePastDayCounts() {
        let messages = [
            TestData.message(id: "today", sentAt: now.addingTimeInterval(-2 * 3600)),
            TestData.message(id: "lastWeek", sentAt: now.addingTimeInterval(-6 * TestData.day)),
        ]
        #expect(InboxComposer.unreadCount(in: messages, lastRead: nil, now: now) == 1)
    }

    @Test func groupsByDayNewestFirst() {
        let messages = [
            TestData.message(id: "yesterday_late", sentAt: TestData.vancouverTime(hour: 22, dayOffset: -1)),
            TestData.message(id: "today_early", sentAt: TestData.vancouverTime(hour: 8)),
            TestData.message(id: "today_late", sentAt: TestData.vancouverTime(hour: 14)),
            TestData.message(id: "yesterday_early", sentAt: TestData.vancouverTime(hour: 7, dayOffset: -1)),
        ]
        let sections = InboxComposer.sections(for: messages, filter: .all, calendar: calendar)

        #expect(sections.count == 2)
        #expect(sections[0].messages.map(\.id) == ["today_late", "today_early"])
        #expect(sections[1].messages.map(\.id) == ["yesterday_late", "yesterday_early"])
        #expect(sections[0].day == calendar.startOfDay(for: now))
    }

    @Test func filtersOffersAndUpdates() {
        let messages = [
            TestData.message(id: "offer", kind: .marketing, sentAt: now),
            TestData.message(id: "update", kind: .transactional, sentAt: now.addingTimeInterval(-60)),
        ]
        let offers = InboxComposer.sections(for: messages, filter: .offers, calendar: calendar)
        #expect(offers.flatMap(\.messages).map(\.id) == ["offer"])
        let updates = InboxComposer.sections(for: messages, filter: .updates, calendar: calendar)
        #expect(updates.flatMap(\.messages).map(\.id) == ["update"])
        #expect(InboxComposer.sections(for: [], filter: .all, calendar: calendar).isEmpty)
    }

    @Test func namesDaysTheWayPeopleDo() {
        func title(dayOffset: Int) -> String {
            InboxComposer.title(
                forDay: calendar.startOfDay(for: TestData.vancouverTime(hour: 12, dayOffset: dayOffset)),
                now: now, calendar: calendar, locale: TestData.americanLocale)
        }
        // "Now" is Wednesday 25 November 2026.
        #expect(title(dayOffset: 0) == "Today")
        #expect(title(dayOffset: -1) == "Yesterday")
        #expect(title(dayOffset: -2) == "Monday")
        #expect(title(dayOffset: -6) == "Thursday")
        #expect(title(dayOffset: -7) == "Nov 18")
        #expect(title(dayOffset: -40) == "Oct 16")
    }
}
