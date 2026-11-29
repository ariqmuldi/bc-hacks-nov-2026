import Foundation
import Testing

@testable import Loop

struct NearbyAlertPlannerTests {
    private func plan(
        _ cards: [LoyaltyCard], muted: Set<BusinessCategory> = [], notifiesAboutOffers: Bool = true,
        from origin: Coordinate? = nil, limit: Int = 20
    ) -> [NearbyAlertCandidate] {
        NearbyAlertPlanner.candidates(
            cards: cards, mutedCategories: muted, notifiesAboutOffers: notifiesAboutOffers, from: origin, limit: limit)
    }

    @Test func aWaitingRewardIsWorthAnAlert() throws {
        let card = TestData.card(stamps: 2, rewards: [TestData.reward(title: "Free latte")])
        let candidate = try #require(plan([card]).first)

        #expect(candidate.reason == .rewardWaiting(rewardTitle: "Free latte"))
        #expect(candidate.businessID == card.businessID)
        #expect(candidate.regionID == card.businessID)
        #expect(candidate.radiusMeters == NearbyAlertCandidate.businessRadiusMeters)
        #expect(candidate.cardID == card.id)
        #expect(candidate.notification?.title == "You're near Test Café")
        #expect(candidate.notification?.body == "Your free latte is waiting. Show your card at the counter.")
        #expect(candidate.notification?.link == .card(id: card.id))
    }

    @Test func oneOrTwoStampsAwayIsWorthAnAlert() throws {
        let twoAway = TestData.card(id: "crd_2", stamps: 8)
        let oneAway = TestData.card(id: "crd_1", business: TestData.business(id: "biz_2"), stamps: 9)

        let candidates = plan([twoAway, oneAway])
        #expect(candidates.count == 2)
        #expect(candidates.contains { $0.reason == .closeToReward(stampsLeft: 2, rewardTitle: "Free coffee") })

        let single = try #require(candidates.first { $0.cardID == "crd_1" })
        #expect(single.notification?.body == "You're 1 stamp away from a free coffee.")
        let double = try #require(candidates.first { $0.cardID == "crd_2" })
        #expect(double.notification?.body == "You're 2 stamps away from a free coffee.")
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
        #expect(candidates.first?.notification?.body == "Double stamps: Earn 2 stamps per visit.")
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

    // MARK: - Nearby promotions

    private func promotionCard(
        id: String = "crd_promo",
        business: BusinessSummary = TestData.business(id: "biz_promo", name: "Promo Tea", category: .bubbleTea),
        stamps: Int = 3,
        rewards: [Reward] = [],
        marketingOptIn: Bool = true,
        promotions: [NearbyPromotion] = [
            TestData.nearbyPromotion(
                id: "cmp_1",
                spots: [
                    TestData.spot(id: "library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200),
                    TestData.spot(id: "bus", latitude: 49.2675, longitude: -123.2471, radiusMeters: 500),
                ])
        ]
    ) -> LoyaltyCard {
        TestData.card(
            id: id, business: business, stamps: stamps, rewards: rewards, marketingOptIn: marketingOptIn,
            nearbyPromotions: promotions)
    }

    @Test func eachSpotOfAPromotionIsItsOwnRegion() throws {
        let hours = TestData.activeHours()
        let card = promotionCard(promotions: [
            TestData.nearbyPromotion(
                id: "cmp_1",
                spots: [
                    TestData.spot(id: "library", latitude: 49.2667, longitude: -123.255, radiusMeters: 200),
                    TestData.spot(id: "bus", latitude: 49.2675, longitude: -123.2471, radiusMeters: 500),
                ],
                activeHours: hours)
        ])
        let candidates = plan([card])

        #expect(candidates.map(\.regionID) == ["promotion:cmp_1:bus", "promotion:cmp_1:library"])
        let library = try #require(candidates.first { $0.regionID == "promotion:cmp_1:library" })
        #expect(library.businessID == "biz_promo")
        #expect(library.cardID == "crd_promo")
        #expect(library.businessName == "Promo Tea")
        #expect(library.latitude == 49.2667)
        #expect(library.longitude == -123.255)
        #expect(library.radiusMeters == 200)
        #expect(library.reason == .promotion(promotionID: "cmp_1", activeHours: hours))
        // The server writes the text of a promotion alert.
        #expect(library.notification == nil)
        #expect(candidates.first { $0.regionID == "promotion:cmp_1:bus" }?.radiusMeters == 500)
    }

    @Test func promotionsNeedTheCardToAcceptThem() {
        #expect(plan([promotionCard(marketingOptIn: false)]).isEmpty)
    }

    @Test func mutedCategoriesSilencePromotions() {
        #expect(plan([promotionCard()], muted: [.bubbleTea]).isEmpty)
        #expect(plan([promotionCard()], muted: [.coffee]).count == 2)
    }

    @Test func switchingOffOfferNotificationsSilencesPromotionsButNotRewards() {
        let card = promotionCard(rewards: [TestData.reward()])
        let candidates = plan([card], notifiesAboutOffers: false)
        #expect(candidates.map(\.regionID) == ["biz_promo"])
        #expect(plan([card], notifiesAboutOffers: true).count == 3)
    }

    @Test func aBusinessCanHaveItsShopAndItsSpotsWatchedTogether() {
        let card = promotionCard(stamps: 9)
        let candidates = plan([card])
        #expect(
            candidates.map(\.regionID) == ["promotion:cmp_1:bus", "promotion:cmp_1:library", "biz_promo"])
        #expect(Set(candidates.map(\.businessID)) == ["biz_promo"])
    }

    @Test func spotsIOSCantWatchAreSkipped() {
        let card = promotionCard(promotions: [
            TestData.nearbyPromotion(
                id: "cmp_1",
                spots: [
                    TestData.spot(id: "zero", radiusMeters: 0),
                    TestData.spot(id: "negative", radiusMeters: -10),
                    TestData.spot(id: "pole", latitude: 95),
                    TestData.spot(id: "nan", longitude: .nan),
                    TestData.spot(id: "fine"),
                ])
        ])
        #expect(plan([card]).map(\.regionID) == ["promotion:cmp_1:fine"])
    }

    @Test func aPromotionThatCanNeverRunIsNotWatched() {
        let card = promotionCard(promotions: [
            TestData.nearbyPromotion(id: "cmp_never", activeHours: TestData.activeHours(weekdays: [])),
            TestData.nearbyPromotion(id: "cmp_ok", activeHours: TestData.activeHours()),
        ])
        #expect(plan([card]).map(\.regionID) == ["promotion:cmp_ok:s1"])
    }

    @Test func aRepeatedSpotIsWatchedOnce() {
        let card = promotionCard(promotions: [
            TestData.nearbyPromotion(id: "cmp_1", spots: [TestData.spot(id: "s1"), TestData.spot(id: "s1")])
        ])
        #expect(plan([card]).map(\.regionID) == ["promotion:cmp_1:s1"])
    }

    @Test func promotionsComeAfterRewardsAndBeforeNearMissesAndOffers() {
        let offerCard = TestData.card(
            id: "crd_offer", business: TestData.business(id: "biz_a", name: "A"), stamps: 1,
            activeOffer: TestData.offer())
        let closeCard = TestData.card(id: "crd_close", business: TestData.business(id: "biz_b", name: "B"), stamps: 9)
        let rewardCard = TestData.card(
            id: "crd_reward", business: TestData.business(id: "biz_c", name: "C"), rewards: [TestData.reward()])
        let promoCard = promotionCard(
            business: TestData.business(id: "biz_d", name: "D"),
            promotions: [TestData.nearbyPromotion(id: "cmp_d", spots: [TestData.spot(id: "s1")])])

        let regions = plan([offerCard, closeCard, promoCard, rewardCard]).map(\.regionID)
        #expect(regions == ["biz_c", "promotion:cmp_d:s1", "biz_b", "biz_a"])
    }

    @Test func theTwentyRegionLimitCoversShopsAndSpotsTogether() {
        let reward = TestData.card(
            id: "crd_reward", business: TestData.business(id: "biz_reward", name: "Reward"),
            rewards: [TestData.reward()])
        let promotions = (0..<5).map { promotion in
            TestData.nearbyPromotion(
                id: "cmp_\(promotion)",
                spots: (0..<5).map { spot in
                    TestData.spot(id: "s\(spot)", latitude: 49.26 + Double(promotion * 5 + spot) * 0.001)
                })
        }
        let promo = promotionCard(promotions: promotions)

        let candidates = plan([promo, reward])
        #expect(candidates.count == NearbyAlertPlanner.maximumRegions)
        #expect(candidates.first?.regionID == "biz_reward")
        #expect(candidates.dropFirst().allSatisfy { $0.regionID.hasPrefix("promotion:") })
    }

    @Test func nearerSpotsWinAndTiesAreBrokenTheSameWayEveryTime() {
        let origin = Coordinate(latitude: 49.2600, longitude: -123.25)
        let near = TestData.spot(id: "near", latitude: 49.2610, radiusMeters: 100)
        let far = TestData.spot(id: "far", latitude: 49.2700, radiusMeters: 100)
        let twinA = TestData.spot(id: "twin_a", latitude: 49.2650, radiusMeters: 100)
        let twinB = TestData.spot(id: "twin_b", latitude: 49.2650, radiusMeters: 100)
        let card = promotionCard(promotions: [
            TestData.nearbyPromotion(id: "cmp_1", spots: [far, twinB, near, twinA])
        ])

        let expected = [
            "promotion:cmp_1:near", "promotion:cmp_1:twin_a", "promotion:cmp_1:twin_b", "promotion:cmp_1:far",
        ]
        #expect(plan([card], from: origin).map(\.regionID) == expected)
        let reversed = promotionCard(promotions: [
            TestData.nearbyPromotion(id: "cmp_1", spots: [twinA, near, twinB, far])
        ])
        #expect(plan([reversed], from: origin).map(\.regionID) == expected)
    }

    @Test func aBigCircleCountsAsCloserThanItsCentre() {
        let origin = Coordinate(latitude: 49.2600, longitude: -123.25)
        // The big circle's centre is farther away, but its edge is already reached.
        let big = TestData.spot(id: "big", latitude: 49.2690, radiusMeters: 1000)
        let small = TestData.spot(id: "small", latitude: 49.2650, radiusMeters: 100)
        let card = promotionCard(promotions: [TestData.nearbyPromotion(id: "cmp_1", spots: [small, big])])
        #expect(plan([card], from: origin).map(\.regionID) == ["promotion:cmp_1:big", "promotion:cmp_1:small"])
    }

    // MARK: - Region changes

    private func region(
        _ id: String, latitude: Double = 49.2667, longitude: Double = -123.255, radius: Double = 200
    ) -> NearbyAlertCandidate {
        NearbyAlertCandidate(
            regionID: id, businessID: "biz_1", cardID: "crd_1", businessName: "Test Café", latitude: latitude,
            longitude: longitude, radiusMeters: radius, reason: .promotion(promotionID: "cmp_1", activeHours: nil))
    }

    @Test func newRegionsAreAdded() {
        let changes = NearbyAlertPlanner.regionChanges(stored: [], monitored: [], wanted: [region("a"), region("b")])
        #expect(changes.removals.isEmpty)
        #expect(changes.additions.map(\.regionID) == ["a", "b"])
    }

    @Test func regionsNoLongerWantedAreRemoved() {
        let changes = NearbyAlertPlanner.regionChanges(
            stored: [region("a"), region("b")], monitored: ["a", "b", "leftover"], wanted: [region("a")])
        #expect(changes.removals == ["b", "leftover"])
        #expect(changes.additions.isEmpty)
    }

    @Test func aRegionWhoseRadiusChangedIsReplaced() {
        let changes = NearbyAlertPlanner.regionChanges(
            stored: [region("a", radius: 200)], monitored: ["a"], wanted: [region("a", radius: 400)])
        #expect(changes.removals == ["a"])
        #expect(changes.additions == [region("a", radius: 400)])
    }

    @Test func aRegionWhoseCentreMovedIsReplaced() {
        let moved = NearbyAlertPlanner.regionChanges(
            stored: [region("a")], monitored: ["a"], wanted: [region("a", latitude: 49.27)])
        #expect(moved.removals == ["a"])
        #expect(moved.additions.map(\.latitude) == [49.27])

        let shifted = NearbyAlertPlanner.regionChanges(
            stored: [region("a")], monitored: ["a"], wanted: [region("a", longitude: -123.26)])
        #expect(shifted.removals == ["a"])
        #expect(shifted.additions.map(\.longitude) == [-123.26])
    }

    @Test func anUnchangedRegionIsLeftAloneEvenIfItsReasonChanged() {
        let stored = region("a")
        let wanted = NearbyAlertCandidate(
            regionID: "a", businessID: "biz_1", cardID: "crd_1", businessName: "Test Café", latitude: stored.latitude,
            longitude: stored.longitude, radiusMeters: stored.radiusMeters,
            reason: .rewardWaiting(rewardTitle: "Free coffee"))
        let changes = NearbyAlertPlanner.regionChanges(stored: [stored], monitored: ["a"], wanted: [wanted])
        #expect(changes == NearbyAlertPlanner.RegionChanges(removals: [], additions: []))
    }

    @Test func aWatchedRegionWithNoSavedCircleIsReplaced() {
        let changes = NearbyAlertPlanner.regionChanges(stored: [], monitored: ["a"], wanted: [region("a")])
        #expect(changes.removals == ["a"])
        #expect(changes.additions.map(\.regionID) == ["a"])
    }

    @Test func aSavedRegionThatIOSForgotIsAddedAgain() {
        let changes = NearbyAlertPlanner.regionChanges(stored: [region("a")], monitored: [], wanted: [region("a")])
        #expect(changes.removals.isEmpty)
        #expect(changes.additions.map(\.regionID) == ["a"])
    }

    @Test func aRepeatedWantedRegionIsAddedOnce() {
        let changes = NearbyAlertPlanner.regionChanges(
            stored: [], monitored: [], wanted: [region("a"), region("a", radius: 900)])
        #expect(changes.additions == [region("a")])
    }

    // MARK: - Saved candidates

    @Test func candidatesSavedByTheOlderAppStillLoad() throws {
        // Written before regions had their own id and radius.
        let json = """
            [{"businessID":"biz_1","cardID":"crd_1","businessName":"Test Café","latitude":49.2664,
              "longitude":-123.25,"reason":{"rewardWaiting":{"rewardTitle":"Free coffee"}}}]
            """
        let decoded = try JSONDecoder().decode([NearbyAlertCandidate].self, from: Data(json.utf8))
        let candidate = try #require(decoded.first)
        #expect(candidate.regionID == "biz_1")
        #expect(candidate.radiusMeters == NearbyAlertCandidate.businessRadiusMeters)
        #expect(candidate.reason == .rewardWaiting(rewardTitle: "Free coffee"))
    }

    @Test func candidatesRoundTripThroughStorage() throws {
        let hours = TestData.activeHours()
        let original = [
            region("promotion:cmp_1:s1"),
            NearbyAlertCandidate(
                regionID: "promotion:cmp_2:s1", businessID: "biz_2", cardID: "crd_2", businessName: "Other",
                latitude: 49.1, longitude: -123.1, radiusMeters: 1000,
                reason: .promotion(promotionID: "cmp_2", activeHours: hours)),
        ]
        let data = try JSONEncoder().encode(original)
        #expect(try JSONDecoder().decode([NearbyAlertCandidate].self, from: data) == original)
    }
}
