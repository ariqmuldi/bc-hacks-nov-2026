import SwiftUI

/// The tabs, plus the sheets that can appear over any of them.
///
/// The system tab bar is hidden in favour of `GlassTabBar`, which keeps Scan beside the tabs. Cards,
/// Savings and Inbox stay real tabs so links and notifications can open them; they're reached from
/// Discover's header instead of the bar.
struct MainTabView: View {
    @Environment(AppModel.self) private var app
    /// A link the scanner found. It's sent once the scanner has finished closing.
    @State private var scannedTapURL: URL?

    var body: some View {
        @Bindable var router = app.router

        TabView(selection: $router.selectedTab) {
            Tab(value: AppTab.discover) {
                DiscoverView().hidingSystemTabBar()
            }
            Tab(value: AppTab.map) {
                BusinessMapView().hidingSystemTabBar()
            }
            Tab(value: AppTab.friends) {
                FriendsView().hidingSystemTabBar()
            }
            Tab(value: AppTab.cards) {
                CardsView().hidingSystemTabBar()
            }
            Tab(value: AppTab.savings) {
                SavingsView().hidingSystemTabBar()
            }
            Tab(value: AppTab.inbox) {
                InboxView().hidingSystemTabBar()
            }
        }
        .overlay(alignment: .bottom) {
            GlassTabBar(selection: $router.selectedTab) {
                router.isShowingScanner = true
            }
        }
        .sheet(item: $router.pendingTap) { tap in
            TapResultSheet(url: tap.url, store: app.store)
        }
        #if DEBUG
            // `-LoopStartTab map` as a launch argument opens a tab directly, and
            // `-LoopStartBusiness <id>` opens a business page on Discover, for screenshots and demos.
            .onAppear {
                if let raw = UserDefaults.standard.string(forKey: "LoopStartTab"), let tab = AppTab(rawValue: raw) {
                    router.selectedTab = tab
                }
                if let id = UserDefaults.standard.string(forKey: "LoopStartBusiness") {
                    router.selectedTab = .discover
                    router.discoverPath.append(Route.business(id: id))
                }
            }
        #endif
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

/// The floating tab bar: Discover, Map and Friends on glass, with Scan on its own.
struct GlassTabBar: View {
    /// The space each tab keeps clear at the bottom so its content isn't hidden behind the bar.
    static let reservedHeight: CGFloat = 64

    @Binding var selection: AppTab
    let onScan: () -> Void
    @Namespace private var namespace

    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 2) {
                ForEach(AppTab.barTabs, id: \.self) { tab in
                    let isSelected = selection == tab
                    Button {
                        withAnimation(.snappy(duration: 0.3)) {
                            selection = tab
                        }
                    } label: {
                        Text(tab.title)
                            .font(.subheadline.weight(isSelected ? .semibold : .regular))
                            .foregroundStyle(isSelected ? .primary : .secondary)
                            .padding(.horizontal, 16)
                            .frame(minHeight: 44)
                            .background {
                                if isSelected {
                                    Capsule()
                                        .fill(Color(.systemBackground).opacity(0.92))
                                        .shadow(color: .black.opacity(0.08), radius: 3, y: 1)
                                        .matchedGeometryEffect(id: "selection", in: namespace)
                                }
                            }
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(isSelected ? [.isSelected] : [])
                }
            }
            .padding(4)
            .glassSurface(interactive: true)

            Spacer(minLength: 0)

            Button(action: onScan) {
                Image(systemName: "qrcode.viewfinder")
                    .font(.title2.weight(.medium))
                    .foregroundStyle(Color(.systemBackground))
                    .frame(width: 52, height: 52)
                    .background(Color(.label), in: Circle())
                    .shadow(color: .black.opacity(0.25), radius: 12, y: 8)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Scan")
            .accessibilityHint("Scan the code at the counter to collect a stamp")
        }
        .padding(.horizontal, 20)
        .padding(.top, 6)
        .padding(.bottom, 2)
        .sensoryFeedback(.selection, trigger: selection)
    }
}

extension View {
    /// Hides the system tab bar; `GlassTabBar` replaces it.
    fileprivate func hidingSystemTabBar() -> some View {
        toolbarVisibility(.hidden, for: .tabBar)
    }

    /// Keeps the bottom of a tab's content clear of `GlassTabBar`. Apply it inside the tab's
    /// `NavigationStack`, which doesn't pass outer safe-area padding down to its screens.
    func tabBarClearance() -> some View {
        safeAreaPadding(.bottom, GlassTabBar.reservedHeight)
    }
}

#Preview("Main tabs") {
    MainTabView()
        .environment(AppModel.preview(source: .sample))
}
