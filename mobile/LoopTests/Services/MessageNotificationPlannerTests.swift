import Foundation
import Testing

@testable import Loop

struct MessageNotificationPlannerTests {
    private let categories: [String: BusinessCategory] = ["biz_coffee": .coffee, "biz_barber": .barber]

    private func plan(
        _ messages: [LoopMessage], settings: MessageNotificationPlanner.Settings = .init()
    ) -> [LocalNotification] {
        MessageNotificationPlanner.notifications(
            for: messages, settings: settings, categoryByBusinessID: categories)
    }

    @Test func aMessageBecomesANotificationThatOpensItsCard() throws {
        let message = TestData.message(id: "msg_9", cardID: "crd_9", businessID: "biz_coffee")
        let notification = try #require(plan([message]).first)

        #expect(notification.id == "message-msg_9")
        #expect(notification.title == "Test Café")
        #expect(notification.body == "Message msg_9")
        #expect(notification.link == .card(id: "crd_9"))
        #expect(notification.threadID == "biz_coffee")
    }

    @Test func updatesAndOffersHaveTheirOwnSwitches() {
        let update = TestData.message(id: "update", kind: .transactional)
        let offer = TestData.message(id: "offer", kind: .marketing)

        #expect(plan([update, offer], settings: .init(notifiesAboutUpdates: false)).map(\.id) == ["message-offer"])
        #expect(plan([update, offer], settings: .init(notifiesAboutOffers: false)).map(\.id) == ["message-update"])
        #expect(
            plan([update, offer], settings: .init(notifiesAboutUpdates: false, notifiesAboutOffers: false)).isEmpty)
    }

    @Test func mutedCategoriesSilenceOffersButNotUpdates() {
        let coffeeOffer = TestData.message(id: "coffee_offer", businessID: "biz_coffee", kind: .marketing)
        let coffeeUpdate = TestData.message(id: "coffee_update", businessID: "biz_coffee", kind: .transactional)
        let barberOffer = TestData.message(id: "barber_offer", businessID: "biz_barber", kind: .marketing)
        let unknownOffer = TestData.message(id: "unknown_offer", businessID: "biz_unknown", kind: .marketing)

        let planned = plan(
            [coffeeOffer, coffeeUpdate, barberOffer, unknownOffer], settings: .init(mutedCategories: [.coffee]))
        #expect(Set(planned.map(\.id)) == ["message-coffee_update", "message-barber_offer", "message-unknown_offer"])
    }

    @Test func aBurstOnlyNotifiesAboutTheNewestFew() {
        let messages = (0..<6).map { index in
            TestData.message(id: "msg_\(index)", sentAt: TestData.now.addingTimeInterval(Double(index) * 60))
        }
        let planned = plan(messages.shuffled())
        #expect(planned.map(\.id) == ["message-msg_5", "message-msg_4", "message-msg_3"])
        #expect(planned.count == MessageNotificationPlanner.maximumPerBatch)
    }

    @Test func messagesAlreadyShownAsNearbyAlertsAreNotNotifiedAgain() {
        let shown = TestData.message(id: "nearby", kind: .marketing, shownAsNearbyAlert: true)
        let shownUpdate = TestData.message(id: "nearby_update", kind: .transactional, shownAsNearbyAlert: true)
        let other = TestData.message(id: "other", kind: .marketing, sentAt: TestData.now.addingTimeInterval(-60))
        #expect(plan([shown, shownUpdate, other]).map(\.id) == ["message-other"])
    }

    @Test func aNearbyAlertUsesTheSameNotificationAsTheMessage() {
        let message = TestData.message(id: "msg_near", cardID: "crd_9", businessID: "biz_coffee", kind: .marketing)
        #expect(plan([message]) == [MessageNotificationPlanner.notification(for: message)])
    }

    @Test func nothingInMeansNothingOut() {
        #expect(plan([]).isEmpty)
    }
}
