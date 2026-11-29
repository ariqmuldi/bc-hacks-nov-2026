import SwiftUI

/// The five tabs, plus the sheets that can appear over any of them.
struct MainTabView: View {
    @Environment(AppModel.self) private var app
    /// A link the scanner found. It's sent once the scanner has finished closing.
    @State private var scannedTapURL: URL?

    var body: some View {
        @Bindable var router = app.router

        TabView(selection: $router.selectedTab) {
            Tab("Discover", systemImage: "sparkle.magnifyingglass", value: AppTab.discover) {
                DiscoverView()
            }
            Tab("Map", systemImage: "map.fill", value: AppTab.map) {
                BusinessMapView()
            }
            Tab("Cards", systemImage: "wallet.pass.fill", value: AppTab.cards) {
                CardsView()
            }
            .badge(app.readyRewardCount)
            Tab("Savings", systemImage: "chart.bar.fill", value: AppTab.savings) {
                SavingsView()
            }
            Tab("Inbox", systemImage: "bell.fill", value: AppTab.inbox) {
                InboxView()
            }
            .badge(app.unreadMessageCount)
        }
        .sheet(item: $router.pendingTap) { tap in
            TapResultSheet(url: tap.url, store: app.store)
        }
        .sheet(isPresented: $router.isShowingSettings) {
            SettingsView()
        }
        .sheet(isPresented: $router.isShowingScanner, onDismiss: submitScannedTap) {
            TapScannerSheet { url in
                scannedTapURL = url
                router.isShowingScanner = false
            }
        }
    }
}

extension MainTabView {
    /// One sheet has to finish closing before the next can open, so the tap waits for the scanner.
    private func submitScannedTap() {
        guard let url = scannedTapURL else { return }
        scannedTapURL = nil
        app.router.pendingTap = PendingTap(url: url)
    }
}

#Preview("Main tabs") {
    MainTabView()
        .environment(AppModel.preview())
}
