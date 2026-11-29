import Foundation
import Testing

@testable import Loop

struct NearbyAlertPlannerTests {
    private func plan(
        _ cards: [LoyaltyCard], muted: Set<BusinessCategory> = [], from origin: Coordinate? = nil, limit: Int = 20
    ) -> [NearbyAlertCandidate] {
        NearbyAlertPlanner.candidates(cards: cards, mutedCategories: muted, from: origin, limit: limit)
    }

    @Test func aWaitingRewardIsWorthAnAlert() throws {
        let card = TestData.card(stamps: 2, rewards: [TestData.reward(title: "Free latte")])
        let candidate = try #require(plan([card]).first)

        #expect(candidate.reason == .rewardWaiting(rewardTitle: "Free latte"))
        #expect(candidate.businessID == card.businessID)
        #expect(candidate.cardID == card.id)
        #expect(candidate.notification.title == "You're near Test Café")
        #expect(candidate.notification.body == "Your free latte is waiting. Show your card at the counter.")
        #expect(candidate.notification.link == .card(id: card.id))
    }

    @Test func oneOrTwoStampsAwayIsWorthAnAlert() throws {
        let twoAway = TestData.card(id: "crd_2", stamps: 8)
        let oneAway = TestData.card(id: "crd_1", business: TestData.business(id: "biz_2"), stamps: 9)

        let candidates = plan([twoAway, oneAway])
        #expect(candidates.count == 2)
        #expect(candidates.contains { $0.reason == .closeToReward(stampsLeft: 2, rewardTitle: "Free coffee") })

        let single = try #require(candidates.first { $0.cardID == "crd_1" })
        #expect(single.notification.body == "You're 1 stamp away from a free coffee.")
        let double = try #require(candidates.first { $0.cardID == "crd_2" })
        #expect(double.notification.body == "You're 2 stamps away from a free coffee.")
    }

    @Test func cardsWithNothingGoingOnAreLeftOut() {
        #expect(plan([TestData.card(stamps: 3)]).isEmpty)
        #expect(plan([]).isEmpty)
    }

    @Test func anOfferCountsOnlyWhenTheUserAcceptsOffers() throws {
        let offer = TestData.offer(title: "Double stamps")
        let optedIn = TestData.card(id: "crd_in", stamps: 1, activeOffer: offer)
        let optedOut = TestData.card(
            id: "crd_out", business: TestData.business(id: "biz_2"), stamps: 1, marketingOptIn: false,
            activeOffer: offer)

        let candidates = plan([optedIn, optedOut])
        #expect(candidates.map(\.cardID) == ["crd_in"])
        #expect(candidates.first?.reason == .offer(title: "Double stamps", description: "Earn 2 stamps per visit."))
        #expect(candidates.first?.notification.body == "Double stamps: Earn 2 stamps per visit.")
    }

    @Test func mutedCategoriesSilenceOffersButNotRewards() {
        let coffee = TestData.business(id: "biz_coffee", category: .coffee)
        let offerCard = TestData.card(id: "crd_offer", business: coffee, stamps: 1, activeOffer: TestData.offer())
        let rewardCard = TestData.card(
            id: "crd_reward", business: TestData.business(id: "biz_coffee_2", category: .coffee),
            rewards: [TestData.reward()])

        let candidates = plan([offerCard, rewardCard], muted: [.coffee])
        #expect(candidates.map(\.cardID) == ["crd_reward"])
    }

    @Test func rewardsComeBeforeNearMissesAndOffers() {
        let offerCard = TestData.card(
            id: "crd_offer", business: TestData.business(id: "biz_a", name: "A"), stamps: 1,
            activeOffer: TestData.offer())
        let closeCard = TestData.card(id: "crd_close", business: TestData.business(id: "biz_b", name: "B"), stamps: 9)
        let rewardCard = TestData.card(
            id: "crd_reward", business: TestData.business(id: "biz_c", name: "C"), rewards: [TestData.reward()])

        #expect(plan([offerCard, closeCard, rewardCard]).map(\.cardID) == ["crd_reward", "crd_close", "crd_offer"])
    }

    @Test func nearerBusinessesWinWhenThereAreTooManyToWatch() {
        let origin = Coordinate(latitude: 49.2664, longitude: -123.25)
        let cards = (0..<25).map { index in
            TestData.card(
                id: "crd_\(index)",
                business: TestData.business(
                    id: "biz_\(index)", name: "Shop \(index)", latitude: 49.2664 + Double(index) * 0.001),
                rewards: [TestData.reward()])
        }

        let candidates = plan(cards.reversed(), from: origin)
        #expect(candidates.count == NearbyAlertPlanner.maximumRegions)
        #expect(candidates.first?.businessID == "biz_0")
        #expect(candidates.last?.businessID == "biz_19")
    }

    @Test func aLimitOfZeroWatchesNothing() {
        #expect(plan([TestData.card(rewards: [TestData.reward()])], limit: 0).isEmpty)
    }
}
