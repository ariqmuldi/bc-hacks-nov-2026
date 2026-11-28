import Foundation
import Observation

/// The tabs along the bottom of the app. The raw value is the tab's name in `loop://` links.
enum AppTab: String, Hashable, Sendable {
    case discover
    case map
    case cards
    case savings
    case inbox
}

/// A screen that can be pushed onto any tab's navigation stack.
enum Route: Hashable, Sendable {
    case business(id: String)
    case card(id: String)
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
    var cardsPath: [Route] = []
    var savingsPath: [Route] = []
    var inboxPath: [Route] = []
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
        }
    }

    func showBusiness(id: String) {
        isShowingSettings = false
        selectedTab = .discover
        discoverPath = [.business(id: id)]
    }

    func showCard(id: String) {
        isShowingSettings = false
        selectedTab = .cards
        cardsPath = [.card(id: id)]
    }

    /// Returns every tab to its first screen.
    func reset() {
        selectedTab = .discover
        discoverPath = []
        mapPath = []
        cardsPath = []
        savingsPath = []
        inboxPath = []
        pendingTap = nil
        isShowingSettings = false
        isShowingScanner = false
    }
}
