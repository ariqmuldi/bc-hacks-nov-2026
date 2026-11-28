import Foundation

/// Facts about how the app was launched.
enum AppEnvironment {
    /// `true` while the app is only running as the host for unit tests.
    static var isRunningTests: Bool {
        let environment = ProcessInfo.processInfo.environment
        return environment["XCTestConfigurationFilePath"] != nil || environment["XCTestSessionIdentifier"] != nil
    }

    /// The marketing version from Info.plist, for example `0.1.0`.
    static var appVersion: String {
        Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
    }
}
