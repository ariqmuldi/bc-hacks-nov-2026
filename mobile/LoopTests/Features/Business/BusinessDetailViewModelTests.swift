import Foundation
import Testing

@testable import Loop

@MainActor
struct BusinessDetailViewModelTests {
    @Test func loadsTheDetails() async throws {
        let (store, _) = try await TestStores.live()
        let model = BusinessDetailViewModel(businessID: "biz_rise_crumb", store: store)
        #expect(model.phase == .loading)

        await model.load()

        #expect(model.phase == .loaded)
        #expect(model.detail?.summary.name == "Rise & Crumb Bakery")
        #expect(model.detail?.hours.count == 7)
        store.stop()
    }

    @Test func reportsABusinessThatDoesNotExist() async throws {
        let (store, _) = try await TestStores.live()
        let model = BusinessDetailViewModel(businessID: "biz_missing", store: store)

        await model.load()

        #expect(model.phase == .failed("That business doesn't exist."))
        #expect(model.detail == nil)
        store.stop()
    }

    @Test func keepsLoadedDetailsWhenARefreshFails() async throws {
        let (store, server) = try await TestStores.live()
        let model = BusinessDetailViewModel(businessID: "biz_rise_crumb", store: store)
        await model.load()

        await server.setReachable(false)
        await model.load()

        #expect(model.phase == .loaded)
        #expect(model.detail != nil)
        store.stop()
    }

    @Test func joiningHandsBackTheNewCardWithTheChosenConsent() async throws {
        let (store, _) = try await TestStores.live()
        let model = BusinessDetailViewModel(businessID: "biz_rise_crumb", store: store)
        #expect(model.wantsOffers)
        model.wantsOffers = false

        await model.join()

        let card = try #require(model.joinedCard)
        #expect(card.businessID == "biz_rise_crumb")
        #expect(!card.marketingOptIn)
        #expect(model.joinErrorMessage == nil)
        #expect(!model.isJoining)
        #expect(store.card(forBusinessID: "biz_rise_crumb")?.id == card.id)
        store.stop()
    }

    @Test func aFailedJoinExplainsItself() async throws {
        let (store, server) = try await TestStores.live()
        let model = BusinessDetailViewModel(businessID: "biz_rise_crumb", store: store)
        await server.setReachable(false)

        await model.join()

        #expect(model.joinedCard == nil)
        #expect(model.joinErrorMessage == "You're offline. This needs a connection to the Loop server.")
        store.stop()
    }
}
