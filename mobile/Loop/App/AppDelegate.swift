import UIKit

/// Owns the app model and forwards the UIKit callbacks SwiftUI doesn't expose.
@MainActor
final class AppDelegate: NSObject, UIApplicationDelegate {
    private(set) lazy var model = AppModel.live()

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        if !AppEnvironment.isRunningTests {
            // A region event can relaunch the app in the background, so start listening right away.
            model.nearbyAlerts.start()
        }
        return true
    }

    func application(
        _ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
    ) {
        Task {
            await model.didRegisterForRemoteNotifications(deviceToken: deviceToken)
        }
    }

    func application(
        _ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: any Error
    ) {
        model.didFailToRegisterForRemoteNotifications(reason: error.localizedDescription)
    }
}
