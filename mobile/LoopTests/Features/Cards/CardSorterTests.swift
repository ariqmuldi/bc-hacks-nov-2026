import Foundation
import Testing

@testable import Loop

struct CardSorterTests {
    @Test func rewardsFirstThenFewestStampsLeftThenName() {
        let cards = [
            TestData.card(id: "far", business: TestData.business(id: "b1", name: "Zed"), stamps: 1),
            TestData.card(id: "close_b", business: TestData.business(id: "b2", name: "Bravo"), stamps: 8),
            TestData.card(
                id: "ready", business: TestData.business(id: "b3", name: "Yankee"), stamps: 0,
                rewards: [TestData.reward()]),
            TestData.card(id: "close_a", business: TestData.business(id: "b4", name: "alpha"), stamps: 8),
        ]
        #expect(CardSorter.closestToRewardFirst(cards).map(\.id) == ["ready", "close_a", "close_b", "far"])
    }

    @Test func cardProgressNeverGoesOutOfRange() {
        let overfull = TestData.card(stamps: 14)
        #expect(overfull.stampsRemaining == 0)
        #expect(overfull.progress == 1)

        let empty = TestData.card(stamps: 0)
        #expect(empty.stampsRemaining == 10)
        #expect(empty.progress == 0)
        #expect(!empty.hasRewardReady)
    }
}
