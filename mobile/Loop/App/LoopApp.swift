import SwiftUI

@main
struct LoopApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            if AppEnvironment.isRunningTests {
                // Unit tests use the app as their host. Keep it idle so they don't race live services.
                Color.clear
            } else {
                RootView()
                    .environment(appDelegate.model)
            }
        }
        .backgroundTask(.appRefresh(AppModel.backgroundRefreshTaskID)) { [appDelegate] in
            await appDelegate.model.runBackgroundRefresh()
        }
    }
}
