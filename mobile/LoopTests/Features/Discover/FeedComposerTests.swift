import Foundation
import Testing

@testable import Loop

struct FeedComposerTests {
    private let campus = Coordinate(latitude: 49.2664, longitude: -123.25)

    // MARK: - Distance

    @Test func measuresDistanceFromTheUser() throws {
        let nearby = TestData.business(id: "biz_near", latitude: 49.2664, longitude: -123.25)
        let farther = TestData.business(id: "biz_far", latitude: 49.2754, longitude: -123.25)

        let measured = FeedComposer.measuring([nearby, farther], from: campus)
        #expect(try #require(measured[0].distanceMeters) < 1)
        // 0.009 degrees of latitude is almost exactly one kilometer.
        #expect(abs(try #require(measured[1].distanceMeters) - 1000) < 5)
    }

    @Test func keepsTheServersDistancesWithoutALocation() {
        let business = TestData.business(distanceMeters: 240)
        #expect(FeedComposer.measuring([business], from: nil) == [business])
    }

    @Test func sortsNearestFirstWithUnknownDistancesLast() {
        let businesses = [
            TestData.business(id: "c", name: "Charlie", distanceMeters: nil),
            TestData.business(id: "b", name: "Bravo", distanceMeters: 900),
            TestData.business(id: "a", name: "Alpha", distanceMeters: nil),
            TestData.business(id: "d", name: "Delta", distanceMeters: 120),
        ]
        #expect(FeedComposer.sortedByDistance(businesses).map(\.id) == ["d", "b", "a", "c"])
    }

    // MARK: - Shelves

    @Test func buildsTheShelvesInDisplayOrder() {
        let offer = TestData.offer()
        let businesses = [
            TestData.business(id: "biz_a", name: "Alpha", distanceMeters: 500, memberCount: 5),
            TestData.business(id: "biz_b", name: "Bravo", distanceMeters: 100, activeOffer: offer, memberCount: 50),
            TestData.business(id: "biz_c", name: "Charlie", distanceMeters: 300, memberCount: 20, isNew: true),
        ]
        let cards = [TestData.card(id: "crd_b", business: businesses[1], stamps: 9)]

        let sections = FeedComposer.sections(businesses: businesses, cards: cards, favoriteIDs: ["biz_a"])
        #expect(sections.map(\.kind) == [.closeToReward, .offers, .favorites, .nearby, .newOnLoop, .popular])

        #expect(sections[0].content == .cards(cards))
        #expect(sections[1].content == .businesses([businesses[1]]))
        #expect(sections[1].title == "Offers near you")
        #expect(sections[2].content == .businesses([businesses[0]]))
        #expect(sections[3].content == .businesses([businesses[1], businesses[2], businesses[0]]))
        #expect(sections[3].title == "Nearby")
        #expect(sections[4].content == .businesses([businesses[2]]))
        #expect(sections[5].content == .businesses([businesses[1], businesses[2], businesses[0]]))
    }

    @Test func leavesOutShelvesWithNothingInThem() {
        let businesses = [
            TestData.business(id: "biz_a", name: "Alpha"), TestData.business(id: "biz_b", name: "Bravo"),
        ]
        let sections = FeedComposer.sections(businesses: businesses, cards: [], favoriteIDs: [])
        #expect(sections.map(\.kind) == [.nearby, .popular])
        // Without a location the shelf can't honestly be called "Nearby".
        #expect(sections[0].title == "On campus")
        #expect(FeedComposer.sections(businesses: [], cards: [], favoriteIDs: []).isEmpty)
    }

    @Test func closeToARewardPutsReadyRewardsFirstAndSkipsDistantCards() {
        let ready = TestData.card(
            id: "crd_ready", business: TestData.business(id: "biz_1"), stamps: 1, rewards: [TestData.reward()])
        let oneAway = TestData.card(id: "crd_one", business: TestData.business(id: "biz_2"), stamps: 9)
        let threeAway = TestData.card(id: "crd_three", business: TestData.business(id: "biz_3"), stamps: 7)
        let farAway = TestData.card(id: "crd_far", business: TestData.business(id: "biz_4"), stamps: 2)

        let sections = FeedComposer.sections(
            businesses: [], cards: [farAway, threeAway, oneAway, ready], favoriteIDs: [])
        #expect(sections.first?.content == .cards([ready, oneAway, threeAway]))
    }

    @Test func shelvesAreCapped() {
        let businesses = (0..<20).map {
            TestData.business(id: "biz_\($0)", name: "Shop \($0)", distanceMeters: Double($0) * 10)
        }
        let sections = FeedComposer.sections(businesses: businesses, cards: [], favoriteIDs: [])
        guard case .businesses(let nearby) = sections.first?.content else {
            Issue.record("Expected a shelf of businesses.")
            return
        }
        #expect(nearby.count == FeedComposer.shelfLimit)
        #expect(nearby.first?.id == "biz_0")
    }

    // MARK: - Search and filters

    private var catalog: [BusinessSummary] {
        [
            TestData.business(
                id: "biz_cafe", name: "The Library Café", category: .coffee, distanceMeters: 240,
                activeOffer: TestData.offer()),
            TestData.business(
                id: "biz_ramen", name: "Noodle Theory", category: .restaurant, distanceMeters: 1400, isOpenNow: false,
                rewardTitle: "Free ramen bowl"),
            TestData.business(id: "biz_books", name: "Paper Lantern Books", category: .retail, isOpenNow: nil),
        ]
    }

    private func results(_ configure: (inout DiscoverFilter) -> Void, favorites: Set<String> = []) -> [String] {
        var filter = DiscoverFilter()
        configure(&filter)
        return FeedComposer.results(businesses: catalog, filter: filter, favoriteIDs: favorites).map(\.id)
    }

    @Test func searchIgnoresCaseAndAccents() {
        #expect(results { $0.query = "cafe" } == ["biz_cafe"])
        #expect(results { $0.query = "  LIBRARY " } == ["biz_cafe"])
        #expect(results { $0.query = "ramen" } == ["biz_ramen"])
        #expect(results { $0.query = "shops" } == ["biz_books"])
        #expect(results { $0.query = "sushi" }.isEmpty)
    }

    @Test func filtersCombine() {
        #expect(results { $0.category = .coffee } == ["biz_cafe"])
        #expect(results { $0.isOpenNowOnly = true } == ["biz_cafe"])
        #expect(results { $0.hasOfferOnly = true } == ["biz_cafe"])
        #expect(results({ $0.isFavoritesOnly = true }, favorites: ["biz_ramen"]) == ["biz_ramen"])
        #expect(
            results {
                $0.category = .restaurant
                $0.isOpenNowOnly = true
            }.isEmpty)
    }

    @Test func aDistanceLimitDropsFarAndUnmeasuredPlaces() {
        #expect(results { $0.distanceLimit = .fiveHundredMeters } == ["biz_cafe"])
        #expect(results { $0.distanceLimit = .twoKilometers } == ["biz_cafe", "biz_ramen"])
    }

    @Test func listsOnlyCategoriesThatHaveAPlaceWithOtherLast() {
        let businesses = [
            TestData.business(id: "a", category: .other),
            TestData.business(id: "b", category: .barber),
            TestData.business(id: "c", category: .coffee),
            TestData.business(id: "d", category: .coffee),
        ]
        #expect(FeedComposer.categories(in: businesses) == [.coffee, .barber, .other])
        #expect(FeedComposer.categories(in: []).isEmpty)
    }

    @Test func unfilteredResultsAreNearestFirst() {
        #expect(results { _ in } == ["biz_cafe", "biz_ramen", "biz_books"])
    }

    @Test func theFilterKnowsWhenItIsNarrowingTheList() {
        var filter = DiscoverFilter()
        #expect(!filter.isActive)
        #expect(filter.activeOptionCount == 0)

        filter.query = "   "
        #expect(!filter.isActive)

        filter.query = "tea"
        #expect(filter.isActive)

        filter.query = ""
        filter.isOpenNowOnly = true
        filter.distanceLimit = .oneKilometer
        #expect(filter.activeOptionCount == 2)

        filter.clearOptions()
        #expect(!filter.isActive)
    }
}
