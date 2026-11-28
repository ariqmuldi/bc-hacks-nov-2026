import Foundation
import Testing

@testable import Loop

@MainActor
struct CardDetailViewModelTests {
    @Test func loadsTheCardsHistory() async throws {
        let (store, _) = try await TestStores.live()
        let model = CardDetailViewModel(cardID: "crd_library_cafe", store: store)
        #expect(model.phase == .loading)

        await model.load()

        #expect(model.phase == .loaded)
        #expect(model.activity.count == 8)
        #expect(model.messages.count == 3)
        store.stop()
    }

    @Test func saysWhenTheHistoryIsUnavailable() async throws {
        let (store, server) = try await TestStores.live()
        let model = CardDetailViewModel(cardID: "crd_library_cafe", store: store)
        await server.setReachable(false)

        await model.load()

        #expect(model.phase == .unavailable("You're offline. This needs a connection to the Loop server."))
        // The card itself still shows from the store.
        #expect(store.card(id: "crd_library_cafe") != nil)
        store.stop()
    }

    @Test func turningOffersOffUpdatesTheCard() async throws {
        let (store, _) = try await TestStores.live()
        let model = CardDetailViewModel(cardID: "crd_tidewater_tea", store: store)

        await model.setOffers(isOn: false)

        #expect(store.card(id: "crd_tidewater_tea")?.marketingOptIn == false)
        #expect(model.actionErrorMessage == nil)
        #expect(!model.isUpdatingOffers)
        store.stop()
    }

    @Test func aFailedChangeLeavesTheCardAloneAndExplains() async throws {
        let (store, server) = try await TestStores.live()
        let model = CardDetailViewModel(cardID: "crd_tidewater_tea", store: store)
        await server.setReachable(false)

        await model.setOffers(isOn: false)

        #expect(store.card(id: "crd_tidewater_tea")?.marketingOptIn == true)
        #expect(model.actionErrorMessage != nil)
        store.stop()
    }

    @Test func leavingRemovesTheCardAndClosesTheScreen() async throws {
        let (store, _) = try await TestStores.live()
        let model = CardDetailViewModel(cardID: "crd_noodle_theory", store: store)
        #expect(!model.hasLeft)

        await model.leave()

        #expect(model.hasLeft)
        #expect(store.card(id: "crd_noodle_theory") == nil)
        store.stop()
    }

    @Test func aFailedLeaveKeepsTheCard() async throws {
        let (store, server) = try await TestStores.live()
        let model = CardDetailViewModel(cardID: "crd_noodle_theory", store: store)
        await server.setReachable(false)

        await model.leave()

        #expect(!model.hasLeft)
        #expect(model.actionErrorMessage != nil)
        #expect(store.card(id: "crd_noodle_theory") != nil)
        store.stop()
    }
}
