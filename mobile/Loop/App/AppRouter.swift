import Foundation
import Observation

/// The tabs on the tab bar. The raw value is the tab's name in `loop://` links.
enum AppTab: String, CaseIterable, Hashable, Sendable {
    case discover
    case map
    case friends

    var title: String {
        switch self {
        case .discover: "Discover"
        case .map: "Map"
        case .friends: "Friends"
        }
    }

    var systemImage: String {
        switch self {
        case .discover: "sparkles"
        case .map: "map"
        case .friends: "person.2"
        }
    }
}

/// Pages that open from Discover's header rather than having a tab of their own, so they slide in
/// with a back button. The raw value is the page's name in `loop://` links.
enum AppPage: String, CaseIterable, Hashable, Sendable {
    case cards
    case savings
    case inbox
}

/// A screen that can be pushed onto any tab's navigation stack.
enum Route: Hashable, Sendable {
    case business(id: String)
    case card(id: String)
    case page(AppPage)
}

/// A tap link waiting to be sent to the server. Drives the tap result sheet.
struct PendingTap: Identifiable, Equatable, Sendable {
    let id = UUID()
    let url: URL
}

/// Where the user is in the app. Deep links and notifications move them by changing this.
@MainActor
@Observable
final class AppRouter {
    var selectedTab: AppTab = .discover
    var discoverPath: [Route] = []
    var mapPath: [Route] = []
    var friendsPath: [Route] = []
    var pendingTap: PendingTap?
    var isShowingSettings = false
    var isShowingScanner = false

    func open(_ link: DeepLink) {
        switch link {
        case .tap(let url):
            pendingTap = PendingTap(url: url)
        case .business(let id):
            showBusiness(id: id)
        case .card(let id):
            showCard(id: id)
        case .tab(let tab):
            isShowingSettings = false
            selectedTab = tab
        case .page(let page):
            show(page)
        }
    }

    /// Opens a page on Discover, over its first screen.
    func show(_ page: AppPage) {
        isShowingSettings = false
        selectedTab = .discover
        discoverPath = [.page(page)]
    }

    /// Whether a page is open on the Discover tab, even with something pushed on top of it.
    func isShowing(_ page: AppPage) -> Bool {
        selectedTab == .discover && discoverPath.contains(.page(page))
    }

    func showBusiness(id: String) {
        isShowingSettings = false
        selectedTab = .discover
        discoverPath = [.business(id: id)]
    }

    /// Opens a card on top of the user's cards, so going back lands on the rest of them.
    func showCard(id: String) {
        isShowingSettings = false
        selectedTab = .discover
        discoverPath = [.page(.cards), .card(id: id)]
    }

    /// Returns every tab to its first screen.
    func reset() {
        selectedTab = .discover
        discoverPath = []
        mapPath = []
        friendsPath = []
        pendingTap = nil
        isShowingSettings = false
        isShowingScanner = false
    }
}
