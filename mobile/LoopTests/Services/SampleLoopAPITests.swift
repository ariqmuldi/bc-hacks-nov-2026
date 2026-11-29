import Foundation
import Testing

@testable import Loop

struct SampleLoopAPITests {
    private func makeAPI(now: Date = TestData.vancouverTime(hour: 12)) throws -> SampleLoopAPI {
        SampleLoopAPI(
            fixtures: try SampleFixtures.load(now: now),
            calendar: TestData.vancouverCalendar,
            locale: TestData.americanLocale,
            now: { now })
    }

    @Test func listsEveryBusinessByNameWithoutALocation() async throws {
        let businesses = try await makeAPI().businesses(near: nil, category: nil, query: nil)
        #expect(businesses.count == 12)
        #expect(
            businesses.map(\.name)
                == businesses.map(\.name).sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending })
        #expect(businesses.allSatisfy { $0.distanceMeters == nil })
    }

    @Test func sortsByDistanceWhenGivenALocation() async throws {
        let library = Coordinate(latitude: 49.9404, longitude: -119.3953)
        let businesses = try await makeAPI().businesses(near: library, category: nil, query: nil)
        #expect(businesses.first?.id == "biz_library_cafe")
        let distances = businesses.compactMap(\.distanceMeters)
        #expect(distances.count == 12)
        #expect(distances == distances.sorted())
        #expect((distances.first ?? 99) < 1)
    }

    @Test func filtersByCategoryAndSearchText() async throws {
        let api = try makeAPI()
        #expect(try await api.businesses(near: nil, category: .barber, query: nil).map(\.id) == ["biz_fade_factory"])
        #expect(try await api.businesses(near: nil, category: nil, query: "RAMEN").map(\.id) == ["biz_noodle_theory"])
        #expect(try await api.businesses(near: nil, category: .coffee, query: "ramen").isEmpty)
    }

    @Test func worksOutOpeningStatusFromTheHours() async throws {
        // Wednesday at noon: the café (7–6) is open, the barber (opens Tuesday to Saturday at 10) is open,
        // and gelato (from noon) has just opened.
        let noon = try await makeAPI().businesses(near: nil, category: nil, query: nil)
        #expect(noon.first { $0.id == "biz_library_cafe" }?.isOpenNow == true)
        #expect(noon.first { $0.id == "biz_fade_factory" }?.isOpenNow == true)

        // Wednesday at 6:45 in the morning: only the bakery (from 6:30) and the gym (from 6:00) are open.
        let early = try await makeAPI(now: TestData.vancouverTime(hour: 6, minute: 45))
            .businesses(near: nil, category: nil, query: nil)
        #expect(Set(early.filter { $0.isOpenNow == true }.map(\.id)) == ["biz_rise_crumb", "biz_pedal_press"])
        let cafe = try #require(early.first { $0.id == "biz_library_cafe" })
        #expect(cafe.todayHours?.replacingOccurrences(of: "\u{202F}", with: " ") == "7:00 AM – 6:00 PM")
    }

    @Test func marksMembershipOnJoinedBusinesses() async throws {
        let businesses = try await makeAPI().businesses(near: nil, category: nil, query: nil)
        #expect(
            Set(businesses.filter(\.isMember).map(\.id)) == [
                "biz_library_cafe", "biz_noodle_theory", "biz_tidewater_tea",
            ])
    }

    @Test func returnsCardsClosestToARewardFirst() async throws {
        let cards = try await makeAPI().cards()
        #expect(cards.map(\.id) == ["crd_library_cafe", "crd_noodle_theory", "crd_tidewater_tea"])
    }

    @Test func joiningCreatesACardWithAWelcomeStamp() async throws {
        let api = try makeAPI()
        let card = try await api.join(businessID: "biz_rise_crumb", marketingOptIn: false)

        #expect(card.businessID == "biz_rise_crumb")
        #expect(card.stamps == 1)
        #expect(card.stampsRequired == 6)
        #expect(!card.marketingOptIn)
        #expect(card.business.membership?.cardID == card.id)
        #expect(card.scanCode.hasPrefix("LP-"))
        #expect(card.latestMessage?.body == "Welcome to Rise & Crumb Bakery! 1/6. 5 more for a free pastry.")

        #expect(try await api.cards().count == 4)
        let business = try await api.business(id: "biz_rise_crumb", near: nil)
        #expect(business.summary.membership?.stamps == 1)
        let detail = try await api.cardDetail(id: card.id)
        #expect(detail.activity.map(\.type) == [.join])
        #expect(detail.messages.count == 1)
    }

    @Test func joiningTwiceReturnsTheSameCard() async throws {
        let api = try makeAPI()
        let first = try await api.join(businessID: "biz_rise_crumb", marketingOptIn: true)
        let second = try await api.join(businessID: "biz_rise_crumb", marketingOptIn: false)
        #expect(first.id == second.id)
        #expect(second.marketingOptIn)
        #expect(try await api.cards().count == 4)
    }

    @Test func optingOutSticks() async throws {
        let api = try makeAPI()
        let updated = try await api.setMarketingOptIn(cardID: "crd_tidewater_tea", isOptedIn: false)
        #expect(!updated.marketingOptIn)
        #expect(try await api.cardDetail(id: "crd_tidewater_tea").card.marketingOptIn == false)
    }

    @Test func leavingRemovesTheCardItsMessagesAndItsSavings() async throws {
        let api = try makeAPI()
        try await api.leave(cardID: "crd_noodle_theory")

        #expect(try await api.cards().map(\.id) == ["crd_library_cafe", "crd_tidewater_tea"])
        #expect(try await api.messages(since: nil).allSatisfy { $0.cardID != "crd_noodle_theory" })
        let savings = try await api.savings()
        #expect(savings.totalSavedCents == 1650)
        #expect(savings.byBusiness.map(\.businessID) == ["biz_library_cafe"])
        let business = try await api.business(id: "biz_noodle_theory", near: nil)
        #expect(business.summary.membership == nil)
    }

    @Test func messagesCanBeLimitedToThoseAfterADate() async throws {
        let api = try makeAPI()
        let all = try await api.messages(since: nil)
        #expect(all.count == 7)
        #expect(all.map(\.sentAt) == all.map(\.sentAt).sorted(by: >))

        let cutoff = try #require(all.dropFirst(2).first?.sentAt)
        let recent = try await api.messages(since: cutoff)
        #expect(recent.count == 2)
        #expect(recent.allSatisfy { $0.sentAt > cutoff })
    }

    @Test func unknownIDsAreNotFound() async throws {
        let api = try makeAPI()
        await #expect(throws: APIError.notFound("That business doesn't exist.")) {
            try await api.business(id: "biz_nope", near: nil)
        }
        await #expect(throws: APIError.notFound("That card doesn't exist.")) {
            try await api.cardDetail(id: "crd_nope")
        }
        await #expect(throws: APIError.notFound("That card doesn't exist.")) {
            try await api.leave(cardID: "crd_nope")
        }
    }

    @Test func neverPretendsToSignPassesOrProcessTaps() async throws {
        let api = try makeAPI()
        await #expect(throws: APIError.walletPassesUnavailable) {
            try await api.pass(cardID: "crd_library_cafe")
        }
        let link = try #require(URL(string: "https://loop.example/t/k_1"))
        let result = try await api.submitTap(url: link)
        #expect(result.outcome == .invalid)
        #expect(result.card == nil)
        #expect(try await api.health().walletPassesEnabled == false)
    }
}
