import Foundation
import Testing

@testable import Loop

struct NearbyAlertPolicyTests {
    private let calendar = TestData.vancouverCalendar
    private let policy = NearbyAlertPolicy()
    private let afternoon = TestData.vancouverTime(hour: 15)

    private func decide(
        _ businessID: String = "biz_1",
        at date: Date? = nil,
        history: NearbyAlertHistory = NearbyAlertHistory(),
        isEnabled: Bool = true,
        isAppActive: Bool = false,
        respectsQuietHours: Bool = true
    ) -> NearbyAlertPolicy.Decision {
        policy.decision(
            forBusinessID: businessID,
            at: date ?? afternoon,
            history: history,
            calendar: calendar,
            isEnabled: isEnabled,
            isAppActive: isAppActive,
            respectsQuietHours: respectsQuietHours)
    }

    @Test func deliversInTheDaytimeWhenNothingStandsInTheWay() {
        #expect(decide() == .deliver)
    }

    @Test func staysQuietWhenTheFeatureIsOff() {
        #expect(decide(isEnabled: false) == .suppress(.disabled))
    }

    @Test func staysQuietWhileTheUserIsAlreadyInTheApp() {
        #expect(decide(isAppActive: true) == .suppress(.appInUse))
    }

    @Test(arguments: [21, 23, 0, 5, 8])
    func staysQuietOvernight(hour: Int) {
        #expect(decide(at: TestData.vancouverTime(hour: hour)) == .suppress(.quietHours))
    }

    @Test func resumesAtNineInTheMorningAndStopsAtNineAtNight() {
        #expect(decide(at: TestData.vancouverTime(hour: 9)) == .deliver)
        #expect(decide(at: TestData.vancouverTime(hour: 20, minute: 59)) == .deliver)
        #expect(decide(at: TestData.vancouverTime(hour: 8, minute: 59)) == .suppress(.quietHours))
        #expect(decide(at: TestData.vancouverTime(hour: 21)) == .suppress(.quietHours))
    }

    /// A nearby promotion's business sets its own quiet hours, which the server applies.
    @Test(arguments: [7, 8, 21, 23])
    func canSkipThePhonesQuietHours(hour: Int) {
        #expect(decide(at: TestData.vancouverTime(hour: hour), respectsQuietHours: false) == .deliver)
    }

    @Test func skippingQuietHoursKeepsTheOtherRules() {
        let evening = TestData.vancouverTime(hour: 22)
        var history = NearbyAlertHistory()
        history.record(businessID: "biz_1", at: TestData.vancouverTime(hour: 10))

        #expect(decide(at: evening, isEnabled: false, respectsQuietHours: false) == .suppress(.disabled))
        #expect(decide(at: evening, isAppActive: true, respectsQuietHours: false) == .suppress(.appInUse))
        #expect(
            decide("biz_1", at: evening, history: history, respectsQuietHours: false)
                == .suppress(.alreadyAlertedToday))
        for index in 2...3 {
            history.record(businessID: "biz_other_\(index)", at: TestData.vancouverTime(hour: 10 + index))
        }
        #expect(
            decide("biz_4", at: evening, history: history, respectsQuietHours: false) == .suppress(.dailyLimitReached))
    }

    @Test func alertsOncePerBusinessPerDay() {
        var history = NearbyAlertHistory()
        history.record(businessID: "biz_1", at: TestData.vancouverTime(hour: 10))

        #expect(decide("biz_1", history: history) == .suppress(.alreadyAlertedToday))
        #expect(decide("biz_2", history: history) == .deliver)
    }

    @Test func aNewDayResetsTheBusiness() {
        var history = NearbyAlertHistory()
        history.record(businessID: "biz_1", at: TestData.vancouverTime(hour: 19, dayOffset: -1))
        #expect(decide("biz_1", history: history) == .deliver)
    }

    @Test func capsTheNumberOfAlertsInADay() {
        var history = NearbyAlertHistory()
        for index in 1...3 {
            history.record(businessID: "biz_other_\(index)", at: TestData.vancouverTime(hour: 9 + index))
        }
        #expect(decide("biz_1", history: history) == .suppress(.dailyLimitReached))

        var relaxed = policy
        relaxed.dailyLimit = 4
        let decision = relaxed.decision(
            forBusinessID: "biz_1", at: afternoon, history: history, calendar: calendar, isEnabled: true,
            isAppActive: false)
        #expect(decision == .deliver)
    }

    @Test func yesterdaysAlertsDoNotCountTowardsTodaysCap() {
        var history = NearbyAlertHistory()
        for index in 1...5 {
            history.record(businessID: "biz_other_\(index)", at: TestData.vancouverTime(hour: 12, dayOffset: -1))
        }
        #expect(decide("biz_1", history: history) == .deliver)
    }

    @Test func historyCountsAndPrunes() {
        var history = NearbyAlertHistory()
        history.record(businessID: "biz_old", at: TestData.vancouverTime(hour: 12, dayOffset: -9))
        history.record(businessID: "biz_today", at: TestData.vancouverTime(hour: 10))

        #expect(history.alertCount(onSameDayAs: afternoon, calendar: calendar) == 1)
        #expect(history.hasAlerted(businessID: "biz_today", onSameDayAs: afternoon, calendar: calendar))
        #expect(!history.hasAlerted(businessID: "biz_old", onSameDayAs: afternoon, calendar: calendar))

        history.removeEntries(before: afternoon.addingTimeInterval(-7 * TestData.day))
        #expect(history.lastAlertByBusinessID.keys.sorted() == ["biz_today"])
    }

    @Test func historySurvivesBeingSaved() throws {
        var history = NearbyAlertHistory()
        history.record(businessID: "biz_1", at: afternoon)
        let data = try JSONEncoder().encode(history)
        #expect(try JSONDecoder().decode(NearbyAlertHistory.self, from: data) == history)
    }
}
