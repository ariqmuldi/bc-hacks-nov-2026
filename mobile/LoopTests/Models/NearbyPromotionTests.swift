import Foundation
import Testing

@testable import Loop

/// `TestData.now` is Wednesday 25 November 2026 (weekday 3) in Vancouver.
struct NearbyPromotionTests {
    private let weekdayAfternoons = TestData.activeHours(weekdays: [1, 2, 3, 4, 5], startHour: 14, endHour: 18)

    // MARK: - Hours

    @Test func theStartHourCountsAndTheEndHourDoesNot() {
        #expect(!weekdayAfternoons.contains(TestData.vancouverTime(hour: 13, minute: 59)))
        #expect(weekdayAfternoons.contains(TestData.vancouverTime(hour: 14)))
        #expect(weekdayAfternoons.contains(TestData.vancouverTime(hour: 17, minute: 59)))
        #expect(!weekdayAfternoons.contains(TestData.vancouverTime(hour: 18)))
    }

    @Test func onlyTheListedWeekdaysCount() {
        // Saturday 28 and Sunday 29 November.
        #expect(!weekdayAfternoons.contains(TestData.vancouverTime(hour: 15, dayOffset: 3)))
        #expect(!weekdayAfternoons.contains(TestData.vancouverTime(hour: 15, dayOffset: 4)))
        // Friday 27 November.
        #expect(weekdayAfternoons.contains(TestData.vancouverTime(hour: 15, dayOffset: 2)))

        let sundays = TestData.activeHours(weekdays: [0], startHour: 0, endHour: 24)
        #expect(sundays.contains(TestData.vancouverTime(hour: 9, dayOffset: 4)))
        #expect(!sundays.contains(TestData.vancouverTime(hour: 9, dayOffset: 3)))
    }

    @Test func anEndHourOf24RunsUntilMidnight() {
        let evenings = TestData.activeHours(weekdays: [3], startHour: 20, endHour: 24)
        #expect(evenings.contains(TestData.vancouverTime(hour: 23, minute: 59)))
        #expect(!evenings.contains(TestData.vancouverTime(hour: 19, minute: 59)))
        // Midnight is already Thursday, and outside the hours anyway.
        #expect(!evenings.contains(TestData.vancouverTime(hour: 0, dayOffset: 1)))

        let allDay = TestData.activeHours(weekdays: [3], startHour: 0, endHour: 24)
        #expect(allDay.contains(TestData.vancouverTime(hour: 0)))
        #expect(allDay.contains(TestData.vancouverTime(hour: 23, minute: 59)))
    }

    @Test func aWindowThatEndsBeforeItStartsRunsPastMidnightLikeTheServer() {
        let lateNight = TestData.activeHours(weekdays: [4], startHour: 22, endHour: 2)
        // 1am Thursday: the local weekday is Thursday.
        #expect(lateNight.contains(TestData.vancouverTime(hour: 1, dayOffset: 1)))
        #expect(!lateNight.contains(TestData.vancouverTime(hour: 2, dayOffset: 1)))
        // 11pm Wednesday isn't a Thursday.
        #expect(!lateNight.contains(TestData.vancouverTime(hour: 23)))
    }

    @Test func hoursAreReadInThePromotionsTimeZoneNotTheDevices() throws {
        // Fixed instants and zones without daylight saving, so tz database changes can't move them.
        let wednesdayMorningUTC = try #require(LoopJSON.parseDate("2026-11-25T05:30:00.000Z"))
        let sixInTokyo = try #require(LoopJSON.parseDate("2026-11-25T09:00:00.000Z"))
        let tokyo = TestData.activeHours(weekdays: [3], startHour: 14, endHour: 18, timeZone: "Asia/Tokyo")
        let utc = TestData.activeHours(weekdays: [3], startHour: 14, endHour: 18, timeZone: "UTC")
        // 5:30am UTC is 2:30pm in Tokyo.
        #expect(tokyo.contains(wednesdayMorningUTC))
        #expect(!utc.contains(wednesdayMorningUTC))
        // 9am UTC is 6pm in Tokyo: already over.
        #expect(!tokyo.contains(sixInTokyo))

        // 8pm Friday in Honolulu is already Saturday in UTC.
        let fridayEveningHonolulu = try #require(LoopJSON.parseDate("2026-11-28T06:00:00.000Z"))
        let saturdaysUTC = TestData.activeHours(weekdays: [6], startHour: 0, endHour: 24, timeZone: "UTC")
        let fridaysHonolulu = TestData.activeHours(
            weekdays: [5], startHour: 20, endHour: 21, timeZone: "Pacific/Honolulu")
        #expect(saturdaysUTC.contains(fridayEveningHonolulu))
        #expect(fridaysHonolulu.contains(fridayEveningHonolulu))
    }

    @Test func anUnknownTimeZoneLeavesTheDecisionToTheServer() {
        let unknown = TestData.activeHours(weekdays: [], startHour: 3, endHour: 4, timeZone: "Mars/Olympus_Mons")
        #expect(unknown.contains(TestData.vancouverTime(hour: 12)))
    }

    @Test func emptyWindowsNeverRun() {
        let noDays = TestData.activeHours(weekdays: [])
        let noHours = TestData.activeHours(weekdays: [3], startHour: 9, endHour: 9)
        #expect(!noDays.isEverActive)
        #expect(!noHours.isEverActive)
        #expect(weekdayAfternoons.isEverActive)
        #expect(!noDays.contains(TestData.vancouverTime(hour: 15)))
        #expect(!noHours.contains(TestData.vancouverTime(hour: 9)))
    }

    // MARK: - Spots

    @Test func onlyRealCirclesCanBeWatched() {
        #expect(TestData.spot().isWatchable)
        #expect(!TestData.spot(radiusMeters: 0).isWatchable)
        #expect(!TestData.spot(radiusMeters: -50).isWatchable)
        #expect(!TestData.spot(radiusMeters: .infinity).isWatchable)
        #expect(!TestData.spot(latitude: 91).isWatchable)
        #expect(!TestData.spot(longitude: -181).isWatchable)
        #expect(!TestData.spot(latitude: .nan).isWatchable)
    }
}
