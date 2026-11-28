import Foundation
import Testing

@testable import Loop

struct SavingsEstimatorTests {
    private let now = TestData.now

    @Test func assumesWeeklyVisitsWithoutAnyHistory() {
        #expect(SavingsEstimator.visitsPerMonth(from: [], now: now) == 4)

        // A card that's only a few days old says nothing about habits yet.
        let brandNew = TestData.card(lifetimeVisits: 3, joinedAt: now.addingTimeInterval(-3 * TestData.day))
        #expect(SavingsEstimator.visitsPerMonth(from: [brandNew], now: now) == 4)
    }

    @Test func learnsTheVisitRateFromExistingCards() {
        // 12 visits in 60 days and 4 visits in 60 days average out to 4 a month.
        let regular = TestData.card(id: "a", lifetimeVisits: 12, joinedAt: now.addingTimeInterval(-60 * TestData.day))
        let occasional = TestData.card(id: "b", lifetimeVisits: 4, joinedAt: now.addingTimeInterval(-60 * TestData.day))
        let rate = SavingsEstimator.visitsPerMonth(from: [regular, occasional], now: now)
        #expect(abs(rate - 4) < 0.001)
    }

    @Test func keepsTheVisitRateWithinABelievableRange() {
        let daily = TestData.card(lifetimeVisits: 60, joinedAt: now.addingTimeInterval(-30 * TestData.day))
        #expect(SavingsEstimator.visitsPerMonth(from: [daily], now: now) == 12)

        let rare = TestData.card(lifetimeVisits: 1, joinedAt: now.addingTimeInterval(-300 * TestData.day))
        #expect(SavingsEstimator.visitsPerMonth(from: [rare], now: now) == 2)
    }

    @Test func valuesAProgramByTheRewardsItReturnsEachMonth() {
        let program = LoyaltyProgram(
            id: "p", name: "Card", summary: "", stampsRequired: 10, rewardTitle: "Free coffee", rewardValueCents: 550)
        // 4 visits a month fills 40% of a 10-stamp card: 40% of $5.50.
        #expect(SavingsEstimator.monthlyCents(for: program, visitsPerMonth: 4) == 220)

        let broken = LoyaltyProgram(
            id: "p", name: "Card", summary: "", stampsRequired: 0, rewardTitle: "Nothing", rewardValueCents: 550)
        #expect(SavingsEstimator.monthlyCents(for: broken, visitsPerMonth: 4) == 0)
    }

    @Test func suggestsTheNearestProgramsTheUserHasNotJoined() {
        let joined = TestData.business(id: "biz_joined", distanceMeters: 50)
        let businesses = [
            joined,
            TestData.business(id: "biz_far", distanceMeters: 900, stampsRequired: 8, rewardValueCents: 1600),
            TestData.business(id: "biz_near", distanceMeters: 100, stampsRequired: 10, rewardValueCents: 500),
            TestData.business(id: "biz_mid", distanceMeters: 400, stampsRequired: 5, rewardValueCents: 400),
            TestData.business(id: "biz_farthest", distanceMeters: 2000),
        ]
        let estimate = SavingsEstimator.estimate(
            businesses: businesses, cards: [TestData.card(business: joined, joinedAt: now)], now: now)

        #expect(estimate.visitsPerMonth == 4)
        #expect(estimate.suggestions.map(\.id) == ["biz_near", "biz_mid", "biz_far"])
        #expect(estimate.suggestions.map(\.monthlyCents) == [200, 320, 800])
        #expect(estimate.totalMonthlyCents == 1320)
    }

    @Test func hasNothingToSuggestOnceEverythingIsJoined() {
        let business = TestData.business(
            id: "biz_1", membership: MembershipSummary(cardID: "c", stamps: 1, stampsRequired: 10, rewardsAvailable: 0))
        let estimate = SavingsEstimator.estimate(businesses: [business], cards: [], now: now)
        #expect(estimate.suggestions.isEmpty)
        #expect(estimate.totalMonthlyCents == 0)
    }
}
