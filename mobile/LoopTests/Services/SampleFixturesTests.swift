import Foundation
import Testing

@testable import Loop

struct SampleFixturesTests {
    @Test func loadsEveryBusinessAndCard() throws {
        let fixtures = try SampleFixtures.load()
        #expect(fixtures.businesses.count == 12)
        #expect(fixtures.cardDetails.count == 3)
        #expect(fixtures.savings.totalSavedCents == 3250)
    }

    @Test func shiftsDatesByWholeDaysSoTheDataLooksRecent() throws {
        let reference = try #require(LoopJSON.parseDate("2026-11-28T20:00:00.000Z"))
        let later = reference.addingTimeInterval(10.5 * 86_400)
        let fixtures = try SampleFixtures.load(now: later)

        let card = try #require(fixtures.cardDetails.first { $0.card.id == "crd_library_cafe" }?.card)
        let original = try #require(LoopJSON.parseDate("2026-11-26T17:00:00.000Z"))
        #expect(card.lastVisitAt == original.addingTimeInterval(10 * 86_400))

        let newest = try #require(fixtures.cardDetails.flatMap(\.messages).map(\.sentAt).max())
        #expect(newest <= later)
        #expect(later.timeIntervalSince(newest) < 2 * 86_400)
    }

    @Test func keepsDatesAsWrittenAtTheReferenceMoment() throws {
        let reference = try #require(LoopJSON.parseDate("2026-11-28T20:00:00.000Z"))
        let fixtures = try SampleFixtures.load(now: reference)
        let card = try #require(fixtures.cardDetails.first { $0.card.id == "crd_library_cafe" }?.card)
        #expect(card.joinedAt == LoopJSON.parseDate("2026-09-03T20:00:00.000Z"))
    }

    @Test func fixturesAgreeWithEachOther() throws {
        let fixtures = try SampleFixtures.load()
        let businessIDs = Set(fixtures.businesses.map(\.id))

        for detail in fixtures.cardDetails {
            #expect(businessIDs.contains(detail.card.businessID))
            #expect(detail.card.rewardsAvailable == detail.card.rewards.count)
            #expect(detail.card.business.id == detail.card.businessID)
            #expect(detail.messages.allSatisfy { $0.cardID == detail.card.id })
        }
        #expect(fixtures.savings.byBusiness.reduce(0) { $0 + $1.savedCents } == fixtures.savings.totalSavedCents)
        #expect(
            fixtures.savings.byBusiness.reduce(0) { $0 + $1.rewardsRedeemed } == fixtures.savings.rewardsRedeemed)
        #expect(fixtures.businesses.allSatisfy { $0.hours.count == 7 })
    }

    @Test func reportsAMissingFixtureByName() {
        #expect(throws: SampleFixtures.FixtureError.missing("no-such-fixture")) {
            try SampleFixtures.data(named: "no-such-fixture")
        }
    }
}
