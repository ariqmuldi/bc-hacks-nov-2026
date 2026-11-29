import Foundation
import Testing

@testable import Loop

/// Covers what happens when the user walks into a watched place. Core Location isn't involved:
/// the tests hand the service the place that fired, the way its region events do.
@MainActor
final class NearbyAlertServiceTests {
    private let suiteName = "loop.tests.nearby.\(UUID().uuidString)"
    private let defaults: UserDefaults
    private let preferences: AppPreferences
    private let poster = RecordingNotificationPoster()
    private var isAppInForeground = false
    private var triggeredPromotionIDs: [String] = []
    private var serverAnswer: LoopMessage? = TestData.message(
        id: "msg_nearby", businessID: "biz_1", kind: .marketing, shownAsNearbyAlert: true)

    init() throws {
        defaults = try #require(UserDefaults(suiteName: suiteName))
        preferences = AppPreferences(defaults: defaults)
        preferences.isNearbyAlertsEnabled = true
    }

    deinit {
        UserDefaults().removePersistentDomain(forName: suiteName)
    }

    private func makeService() -> NearbyAlertService {
        let service = NearbyAlertService(
            preferences: preferences,
            notifications: poster,
            defaults: defaults,
            currentCalendar: { TestData.vancouverCalendar },
            isAppInForeground: { [unowned self] in isAppInForeground })
        service.triggerPromotion = { [unowned self] promotionID in
            triggeredPromotionIDs.append(promotionID)
            return serverAnswer
        }
        return service
    }

    private func promotionSpot(
        businessID: String = "biz_1", activeHours: NearbyPromotion.ActiveHours? = nil
    ) -> NearbyAlertCandidate {
        NearbyAlertCandidate(
            regionID: NearbyAlertCandidate.promotionRegionID(promotionID: "cmp_1", spotID: "s1"),
            businessID: businessID, cardID: "crd_1", businessName: "Test Café",
            latitude: 49.2667, longitude: -123.255, radiusMeters: 200,
            reason: .promotion(promotionID: "cmp_1", activeHours: activeHours))
    }

    private func businessRegion(businessID: String = "biz_1") -> NearbyAlertCandidate {
        NearbyAlertCandidate(
            regionID: businessID, businessID: businessID, cardID: "crd_1", businessName: "Test Café",
            latitude: 49.2667, longitude: -123.255, radiusMeters: NearbyAlertCandidate.businessRadiusMeters,
            reason: .rewardWaiting(rewardTitle: "Free latte"))
    }

    private let afternoon = TestData.vancouverTime(hour: 15)

    // MARK: - Whether the user is looking at the app

    @Test func aPromotionEntryInTheBackgroundAsksTheServerAndPostsItsMessage() async {
        let service = makeService()

        await service.handleEntry(into: promotionSpot(), at: afternoon)

        #expect(triggeredPromotionIDs == ["cmp_1"])
        #expect(poster.posted.map(\.id) == ["message-msg_nearby"])
    }

    @Test func nothingIsPostedWhileTheUserIsLookingAtTheApp() async {
        isAppInForeground = true
        let service = makeService()

        await service.handleEntry(into: promotionSpot(), at: afternoon)
        await service.handleEntry(into: businessRegion(businessID: "biz_2"), at: afternoon)

        #expect(triggeredPromotionIDs.isEmpty)
        #expect(poster.posted.isEmpty)
    }

    /// iOS relaunches a closed app in the background for a region event, and no screen ever
    /// becomes active, so the app's state has to be read when the user walks in.
    @Test func whetherTheAppIsOpenIsReadWhenTheUserWalksIn() async {
        isAppInForeground = true
        let service = makeService()
        await service.handleEntry(into: promotionSpot(), at: afternoon)
        #expect(triggeredPromotionIDs.isEmpty)

        isAppInForeground = false
        await service.handleEntry(into: promotionSpot(), at: afternoon.addingTimeInterval(60))
        #expect(triggeredPromotionIDs == ["cmp_1"])
        #expect(poster.posted.count == 1)
    }

    // MARK: - Offer notifications

    @Test func aPromotionIsNotSentWhenOfferNotificationsAreOff() async {
        preferences.notifiesAboutOffers = false
        let service = makeService()

        await service.handleEntry(into: promotionSpot(), at: afternoon)

        // The server records a message and counts it against its caps, so it mustn't be asked.
        #expect(triggeredPromotionIDs.isEmpty)
        #expect(poster.posted.isEmpty)
    }

    @Test func businessAlertsDoNotDependOnOfferNotifications() async {
        preferences.notifiesAboutOffers = false
        let service = makeService()

        await service.handleEntry(into: businessRegion(), at: afternoon)

        #expect(poster.posted.map(\.id) == ["nearby-biz_1"])
    }

    // MARK: - Quiet hours

    /// A business can run a promotion early in the morning or late at night. Its own quiet hours
    /// are applied by the server, in the business's time zone.
    @Test(arguments: [7, 19, 22])
    func aPromotionIgnoresThePhonesQuietHours(hour: Int) async {
        let service = makeService()

        await service.handleEntry(into: promotionSpot(), at: TestData.vancouverTime(hour: hour))

        #expect(triggeredPromotionIDs == ["cmp_1"])
        #expect(poster.posted.map(\.id) == ["message-msg_nearby"])
    }

    @Test func aPromotionStillFollowsItsOwnActiveHours() async {
        let service = makeService()
        let mornings = TestData.activeHours(startHour: 7, endHour: 9)

        await service.handleEntry(into: promotionSpot(activeHours: mornings), at: TestData.vancouverTime(hour: 10))
        #expect(triggeredPromotionIDs.isEmpty)

        await service.handleEntry(into: promotionSpot(activeHours: mornings), at: TestData.vancouverTime(hour: 7))
        #expect(triggeredPromotionIDs == ["cmp_1"])
    }

    @Test func businessAlertsKeepThePhonesQuietHours() async {
        let service = makeService()

        await service.handleEntry(into: businessRegion(), at: TestData.vancouverTime(hour: 7))
        #expect(poster.posted.isEmpty)

        await service.handleEntry(into: businessRegion(), at: TestData.vancouverTime(hour: 9))
        #expect(poster.posted.map(\.id) == ["nearby-biz_1"])
    }

    // MARK: - Limits

    @Test func aBusinessAlertsOnceADayEvenFromAPromotion() async {
        let service = makeService()

        await service.handleEntry(into: promotionSpot(), at: TestData.vancouverTime(hour: 8))
        await service.handleEntry(into: businessRegion(), at: TestData.vancouverTime(hour: 15))
        await service.handleEntry(into: promotionSpot(), at: TestData.vancouverTime(hour: 22))

        #expect(triggeredPromotionIDs == ["cmp_1"])
        #expect(poster.posted.map(\.id) == ["message-msg_nearby"])
    }

    @Test func nothingIsRecordedWhenTheServerSaysNo() async {
        serverAnswer = nil
        let service = makeService()

        await service.handleEntry(into: promotionSpot(), at: TestData.vancouverTime(hour: 8))
        await service.handleEntry(into: businessRegion(), at: TestData.vancouverTime(hour: 15))

        #expect(poster.posted.map(\.id) == ["nearby-biz_1"])
    }
}
