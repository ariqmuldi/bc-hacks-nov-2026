import SwiftUI

/// Registers the screens every tab's navigation stack can push.
private struct RouteDestinations: ViewModifier {
    @Environment(AppModel.self) private var app

    func body(content: Content) -> some View {
        content.navigationDestination(for: Route.self) { route in
            switch route {
            case .business(let id):
                BusinessDetailView(businessID: id, store: app.store)
            case .card(let id):
                CardDetailView(cardID: id, store: app.store)
            case .page(.cards):
                CardsView()
            case .page(.savings):
                SavingsView()
            case .page(.inbox):
                InboxView()
            }
        }
    }
}

extension View {
    /// Lets `NavigationLink(value: Route…)` work inside this navigation stack.
    func loopRouteDestinations() -> some View {
        modifier(RouteDestinations())
    }
}
