import Foundation
import Testing

@testable import Loop

@MainActor
struct AppModelTests {
    /// A model on sample data with its own throwaway settings.
    private func makeModel(hasCards: Bool = true) throws -> (model: AppModel, cleanUp: () -> Void) {
        let suiteName = "loop.tests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        let model = AppModel.preview(hasCards: hasCards, defaults: defaults)
        return (model, { defaults.removePersistentDomain(forName: suiteName) })
    }

    @Test func favoritesToggleAndPersist() throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }
        #expect(!model.isFavorite("biz_library_cafe"))

        model.toggleFavorite("biz_library_cafe")
        #expect(model.isFavorite("biz_library_cafe"))
        #expect(model.preferences.favoriteBusinessIDs == ["biz_library_cafe"])

        model.toggleFavorite("biz_library_cafe")
        #expect(!model.isFavorite("biz_library_cafe"))
    }

    @Test func countsRewardsAndUnreadMessages() throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }
        #expect(model.readyRewardCount == 1)

        // Pretend the inbox was last opened just before the newest message arrived.
        let newest = try #require(model.store.messages.first)
        model.preferences.lastInboxRead = newest.sentAt.addingTimeInterval(-1)
        #expect(model.unreadMessageCount == 1)

        model.markInboxRead()
        #expect(model.unreadMessageCount == 0)

        let (empty, cleanUpEmpty) = try makeModel(hasCards: false)
        defer { cleanUpEmpty() }
        #expect(empty.readyRewardCount == 0)
        #expect(empty.unreadMessageCount == 0)
    }

    @Test func onlyCardsWithAShareableInviteCanInvite() throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }
        // Tidewater Tea has referrals off in the sample data.
        #expect(model.invitableCards.map(\.id) == ["crd_library_cafe", "crd_noodle_theory"])

        let (empty, cleanUpEmpty) = try makeModel(hasCards: false)
        defer { cleanUpEmpty() }
        #expect(empty.invitableCards.isEmpty)
    }

    @Test func theInviteRowShowsMadeUpFriendsOnlyWithSampleData() throws {
        let (live, cleanUp) = try makeModel()
        defer { cleanUp() }
        #expect(live.inviteRowFriends.isEmpty)

        let suiteName = "loop.tests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suiteName))
        defer { defaults.removePersistentDomain(forName: suiteName) }
        let sample = AppModel.preview(source: .sample, defaults: defaults)
        #expect(sample.inviteRowFriends.count == 3)
    }

    @Test func opensLinksItUnderstandsAndIgnoresTheRest() throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }

        #expect(model.open(try #require(URL(string: "loop://card/crd_library_cafe"))))
        #expect(model.router.selectedTab == .discover)
        #expect(model.router.discoverPath == [.page(.cards), .card(id: "crd_library_cafe")])

        #expect(!model.open(try #require(URL(string: "https://example.com/somewhere"))))
        #expect(model.router.discoverPath == [.page(.cards), .card(id: "crd_library_cafe")])
    }

    @Test func measuresDistancesOnlyWhenLocationIsKnown() throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }
        // Tests never grant location, so the list keeps the server's (absent) distances.
        #expect(model.businesses.count == 12)
        #expect(model.businesses.allSatisfy { $0.distanceMeters == nil })
        #expect(model.business(id: "biz_library_cafe")?.name == "The Library Café")
        #expect(model.business(id: "biz_missing") == nil)
    }

    @Test func rejectsAServerAddressThatIsNotOne() async throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }
        let original = model.server

        #expect(await model.applyServerAddress("not a server") == false)
        #expect(model.server == original)
        #expect(model.preferences.serverAddressOverride == nil)
    }

    @Test func switchingServersStartsAFreshStore() async throws {
        let (model, cleanUp) = try makeModel()
        defer { cleanUp() }
        let originalStore = model.store
        model.router.show(.savings)

        #expect(await model.applyServerAddress("demo.loop.example/"))

        #expect(model.server.baseURL.absoluteString == "http://demo.loop.example")
        #expect(model.server.isOverride)
        #expect(model.preferences.serverAddressOverride == "http://demo.loop.example")
        #expect(model.store !== originalStore)
        #expect(model.store.serverURL.absoluteString == "http://demo.loop.example")
        #expect(model.router.selectedTab == .discover)
        // The preview "server" is the sample API, which answers the health check.
        #expect(model.store.source == .live)

        await model.resetServerAddress()
        #expect(!model.server.isOverride)
        #expect(model.preferences.serverAddressOverride == nil)
        model.store.stop()
    }
}
