import Foundation
import Testing

@testable import Loop

@MainActor
struct AppRouterTests {
    @Test func aBusinessLinkOpensItOnTheDiscoverTab() {
        let router = AppRouter()
        router.selectedTab = .savings
        router.isShowingSettings = true

        router.open(.business(id: "biz_1"))

        #expect(router.selectedTab == .discover)
        #expect(router.discoverPath == [.business(id: "biz_1")])
        #expect(!router.isShowingSettings)
    }

    @Test func aCardLinkOpensItOnTheCardsTab() {
        let router = AppRouter()
        router.cardsPath = [.card(id: "crd_old")]

        router.open(.card(id: "crd_1"))

        #expect(router.selectedTab == .cards)
        #expect(router.cardsPath == [.card(id: "crd_1")])
    }

    @Test func aTapLinkQueuesTheTapSheet() throws {
        let router = AppRouter()
        let url = try #require(URL(string: "https://loop.example/t/k_1"))

        router.open(.tap(url))

        #expect(router.pendingTap?.url == url)
        #expect(router.selectedTab == .discover)
    }

    @Test func aTabLinkSwitchesTabs() {
        let router = AppRouter()
        router.open(.tab(.inbox))
        #expect(router.selectedTab == .inbox)
    }

    @Test func resetReturnsEverythingToTheStart() throws {
        let router = AppRouter()
        router.open(.card(id: "crd_1"))
        router.open(.tap(try #require(URL(string: "https://loop.example/t/k_1"))))
        router.isShowingSettings = true

        router.reset()

        #expect(router.selectedTab == .discover)
        #expect(router.cardsPath.isEmpty)
        #expect(router.pendingTap == nil)
        #expect(!router.isShowingSettings)
    }
}
