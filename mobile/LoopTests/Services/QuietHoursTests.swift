import Foundation
import Testing

@testable import Loop

struct QuietHoursTests {
    private let calendar = TestData.vancouverCalendar

    @Test(arguments: [(21, true), (23, true), (0, true), (8, true), (9, false), (12, false), (20, false)])
    func standardHoursRunOvernightFromNineToNine(hour: Int, isQuiet: Bool) {
        let date = TestData.vancouverTime(hour: hour)
        #expect(QuietHours.standard.contains(date, calendar: calendar) == isQuiet)
    }

    @Test func theLastMinuteBeforeNineInTheMorningIsStillQuiet() {
        #expect(QuietHours.standard.contains(TestData.vancouverTime(hour: 8, minute: 59), calendar: calendar))
        #expect(!QuietHours.standard.contains(TestData.vancouverTime(hour: 20, minute: 59), calendar: calendar))
    }

    @Test func aDaytimeWindowDoesNotWrapAroundMidnight() {
        let siesta = QuietHours(startHour: 13, endHour: 15)
        #expect(siesta.contains(TestData.vancouverTime(hour: 13), calendar: calendar))
        #expect(siesta.contains(TestData.vancouverTime(hour: 14, minute: 59), calendar: calendar))
        #expect(!siesta.contains(TestData.vancouverTime(hour: 15), calendar: calendar))
        #expect(!siesta.contains(TestData.vancouverTime(hour: 2), calendar: calendar))
    }

    @Test func equalStartAndEndMeansNoQuietHours() {
        let none = QuietHours(startHour: 9, endHour: 9)
        #expect(!none.contains(TestData.vancouverTime(hour: 9), calendar: calendar))
        #expect(!none.contains(TestData.vancouverTime(hour: 3), calendar: calendar))
    }
}
