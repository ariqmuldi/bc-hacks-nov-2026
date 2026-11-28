import SwiftUI

/// The top of the view tree: onboarding on first launch, the tabs after that.
struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            if app.preferences.hasCompletedOnboarding {
                MainTabView()
            } else {
                OnboardingView()
            }
        }
        .animation(.default, value: app.preferences.hasCompletedOnboarding)
        .task(id: scenePhase) {
            switch scenePhase {
            case .active:
                await app.activate()
            case .background:
                app.deactivate()
            case .inactive:
                break
            @unknown default:
                break
            }
        }
        .task(id: app.store.cards) {
            // Which businesses are worth a nearby alert depends on the cards, so re-plan when they change.
            await app.updateNearbyAlertRegions()
        }
        .onOpenURL { url in
            app.open(url)
        }
    }
}

#Preview("Tabs") {
    let app = AppModel.preview()
    app.preferences.hasCompletedOnboarding = true
    return RootView()
        .environment(app)
}

#Preview("Onboarding") {
    let app = AppModel.preview()
    app.preferences.hasCompletedOnboarding = false
    return RootView()
        .environment(app)
}
