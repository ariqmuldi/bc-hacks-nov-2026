import SwiftUI

/// The tabs, plus the sheets that can appear over any of them.
///
/// It's the standard tab bar. Scan is the prominent tab, which iOS 27 puts in its own round button
/// beside the tabs; choosing it opens the scanner over the current tab.
/// Cards, Savings and Inbox aren't tabs: they're pages pushed onto Discover (`Route.page`). Don't add
/// them back as tabs, because past five tabs iPhone moves the rest into a system "More" screen.
struct MainTabView: View {
    @Environment(AppModel.self) private var app
    /// A link the scanner found. It's sent once the scanner has finished closing.
    @State private var scannedTapURL: URL?
    /// The tab bar's own selection. It follows the router, except that choosing Scan opens the scanner
    /// and then steps straight back to the tab the user was on.
    @State private var selection: TabItem = .tab(.discover)

    var body: some View {
        @Bindable var router = app.router

        TabView(selection: $selection) {
            ForEach(AppTab.allCases, id: \.self) { tab in
                Tab(tab.title, systemImage: tab.systemImage, value: TabItem.tab(tab)) {
                    switch tab {
                    case .discover: DiscoverView()
                    case .map: BusinessMapView()
                    case .friends: FriendsView()
                    }
                }
            }
            Tab("Scan", systemImage: "qrcode.viewfinder", value: TabItem.scan, role: Self.scanRole) {
                // Never shown: choosing Scan opens the scanner sheet instead.
                Color.clear
            }
        }
        .onChange(of: selection) { previous, current in
            switch current {
            case .tab(let tab):
                if router.selectedTab != tab {
                    router.selectedTab = tab
                }
            case .scan:
                router.isShowingScanner = true
                selection = previous
            }
        }
        .onChange(of: router.selectedTab, initial: true) { _, tab in
            if selection != .tab(tab) {
                selection = .tab(tab)
            }
        }
        .sheet(item: $router.pendingTap) { tap in
            TapResultSheet(url: tap.url, store: app.store)
        }
        #if DEBUG
            // `-LoopStartTab map` (or `savings`, any `loop://` name) as a launch argument opens that screen,
            // and `-LoopStartBusiness <id>` opens a business page on Discover, for screenshots and demos.
            .onAppear {
                if let raw = UserDefaults.standard.string(forKey: "LoopStartTab"),
                    let url = URL(string: "\(DeepLink.scheme)://\(raw)"), let link = DeepLink(url: url)
                {
                    router.open(link)
                }
                if let id = UserDefaults.standard.string(forKey: "LoopStartBusiness") {
                    router.selectedTab = .discover
                    router.discoverPath.append(Route.business(id: id))
                }
            }
        #endif
        .sheet(isPresented: $router.isShowingScanner, onDismiss: submitScannedTap) {
            TapScannerSheet { url in
                scannedTapURL = url
                router.isShowingScanner = false
            }
        }
        .sheet(isPresented: $router.isShowingSettings) {
            SettingsView()
        }
    }

    /// On iOS 27 and later the prominent role splits Scan into its own round button at the end of the
    /// bar. Earlier versions show it as an ordinary tab.
    private static var scanRole: TabRole? {
        if #available(iOS 27.0, *) {
            .prominent
        } else {
            nil
        }
    }
}

/// What the tab bar can select: one of the tabs, or the Scan button beside them.
private enum TabItem: Hashable {
    case tab(AppTab)
    case scan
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
        .environment(AppModel.preview(source: .sample))
}
