import Foundation
import Testing

@testable import Loop

struct OpeningHoursTests {
    private let calendar = TestData.vancouverCalendar
    private let locale = TestData.americanLocale

    /// Open 7 to 6 on weekdays, 9 to 4 on Saturday, closed on Sunday.
    private let cafe = OpeningHours(
        days: [
            DayHours(day: 0, opens: nil, closes: nil),
            DayHours(day: 1, opens: "07:00", closes: "18:00"),
            DayHours(day: 2, opens: "07:00", closes: "18:00"),
            DayHours(day: 3, opens: "07:00", closes: "18:00"),
            DayHours(day: 4, opens: "07:00", closes: "18:00"),
            DayHours(day: 5, opens: "07:00", closes: "18:00"),
            DayHours(day: 6, opens: "09:00", closes: "16:00"),
        ])

    /// Open from 6pm until 2am every night.
    private let lateBar = OpeningHours(days: (0..<7).map { DayHours(day: $0, opens: "18:00", closes: "02:00") })

    /// Formatters put a narrow no-break space before AM and PM; tests compare with a plain space.
    private func plain(_ text: String?) -> String? {
        text?.replacingOccurrences(of: "\u{202F}", with: " ")
    }

    private func status(_ hours: OpeningHours, hour: Int, minute: Int = 0, dayOffset: Int = 0) -> OpeningHours.Status? {
        hours.status(
            at: TestData.vancouverTime(hour: hour, minute: minute, dayOffset: dayOffset), calendar: calendar,
            locale: locale)
    }

    @Test func openDuringTheDay() throws {
        // TestData.now is a Wednesday.
        let midday = try #require(status(cafe, hour: 12))
        #expect(midday.isOpen)
        #expect(plain(midday.todayText) == "7:00 AM – 6:00 PM")
    }

    @Test func closedBeforeOpeningAndFromClosingTime() throws {
        #expect(try #require(status(cafe, hour: 6, minute: 59)).isOpen == false)
        #expect(try #require(status(cafe, hour: 7)).isOpen)
        #expect(try #require(status(cafe, hour: 17, minute: 59)).isOpen)
        #expect(try #require(status(cafe, hour: 18)).isOpen == false)
    }

    @Test func usesEachDaysOwnHours() throws {
        // Saturday is three days after Wednesday, Sunday four.
        let saturday = try #require(status(cafe, hour: 8, dayOffset: 3))
        #expect(!saturday.isOpen)
        #expect(plain(saturday.todayText) == "9:00 AM – 4:00 PM")

        let sunday = try #require(status(cafe, hour: 12, dayOffset: 4))
        #expect(!sunday.isOpen)
        #expect(sunday.todayText == "Closed")
    }

    @Test func staysOpenPastMidnight() throws {
        #expect(try #require(status(lateBar, hour: 23)).isOpen)
        #expect(try #require(status(lateBar, hour: 1, minute: 30)).isOpen)
        #expect(try #require(status(lateBar, hour: 2)).isOpen == false)
        #expect(try #require(status(lateBar, hour: 12)).isOpen == false)
        #expect(plain(try #require(status(lateBar, hour: 12)).todayText) == "6:00 PM – 2:00 AM")
    }

    @Test func aBusinessWithoutHoursHasNoStatus() {
        let unknown = OpeningHours(days: (0..<7).map { DayHours(day: $0, opens: nil, closes: nil) })
        #expect(status(unknown, hour: 12) == nil)
        #expect(status(OpeningHours(days: []), hour: 12) == nil)
    }

    @Test func formatsOneDayOrSaysClosed() {
        #expect(plain(cafe.text(for: cafe.hours(forDay: 6), calendar: calendar, locale: locale)) == "9:00 AM – 4:00 PM")
        #expect(cafe.text(for: cafe.hours(forDay: 0), calendar: calendar, locale: locale) == "Closed")
        #expect(cafe.text(for: nil, calendar: calendar, locale: locale) == "Closed")
    }

    @Test func respectsTwentyFourHourLocales() {
        let german = Locale(identifier: "de_DE")
        let text = cafe.text(for: cafe.hours(forDay: 1), calendar: calendar, locale: german)
        // Whether the opening hour is zero-padded is up to the system; the 24-hour clock is the point.
        #expect(text.hasSuffix("– 18:00"))
        #expect(!text.contains("PM"))
    }

    @Test(arguments: [
        ("07:00", 420), ("00:00", 0), ("23:59", 1439), ("24:00", 1440), ("7:05", 425),
    ])
    func readsTwentyFourHourTimes(text: String, minutes: Int) {
        #expect(OpeningHours.minuteOfDay(from: text) == minutes)
    }

    @Test(arguments: ["", "7", "25:00", "12:60", "noon", "12:30:00"])
    func rejectsMalformedTimes(text: String) {
        #expect(OpeningHours.minuteOfDay(from: text) == nil)
    }
}
