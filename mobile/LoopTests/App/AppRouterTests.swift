import Foundation
import Testing

@testable import Loop

@MainActor
struct AppRouterTests {
    @Test func aBusinessLinkOpensItOnTheDiscoverTab() {
        let router = AppRouter()
        router.selectedTab = .map
        router.isShowingSettings = true

        router.open(.business(id: "biz_1"))

        #expect(router.selectedTab == .discover)
        #expect(router.discoverPath == [.business(id: "biz_1")])
        #expect(!router.isShowingSettings)
    }

    @Test func aCardLinkOpensItOverTheUsersCards() {
        let router = AppRouter()
        router.selectedTab = .friends
        router.discoverPath = [.business(id: "biz_old")]

        router.open(.card(id: "crd_1"))

        #expect(router.selectedTab == .discover)
        #expect(router.discoverPath == [.page(.cards), .card(id: "crd_1")])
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
        router.open(.tab(.friends))
        #expect(router.selectedTab == .friends)
    }

    @Test func aPageLinkOpensItOnDiscover() {
        let router = AppRouter()
        router.selectedTab = .map
        router.isShowingSettings = true

        router.open(.page(.inbox))

        #expect(router.selectedTab == .discover)
        #expect(router.discoverPath == [.page(.inbox)])
        #expect(!router.isShowingSettings)
    }

    @Test func aPageCountsAsShowingUntilItLeavesTheStackOrTheTab() {
        let router = AppRouter()
        router.show(.inbox)
        #expect(router.isShowing(.inbox))
        #expect(!router.isShowing(.savings))

        // A message's card pushed on top keeps the inbox open underneath.
        router.discoverPath.append(.card(id: "crd_1"))
        #expect(router.isShowing(.inbox))

        router.selectedTab = .map
        #expect(!router.isShowing(.inbox))

        router.selectedTab = .discover
        router.discoverPath = []
        #expect(!router.isShowing(.inbox))
    }

    @Test func resetReturnsEverythingToTheStart() throws {
        let router = AppRouter()
        router.open(.card(id: "crd_1"))
        router.open(.tap(try #require(URL(string: "https://loop.example/t/k_1"))))
        router.isShowingSettings = true

        router.reset()

        #expect(router.selectedTab == .discover)
        #expect(router.discoverPath.isEmpty)
        #expect(router.pendingTap == nil)
        #expect(!router.isShowingSettings)
    }
}
