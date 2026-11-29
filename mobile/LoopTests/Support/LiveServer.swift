import Foundation

@testable import Loop

/// The real server that `LiveServerContractTests` should talk to, if one was given.
enum LiveServer {
    /// Read from `LOOP_LIVE_SERVER`. Pass it to `xcodebuild` as `TEST_RUNNER_LOOP_LIVE_SERVER`.
    static var baseURL: URL? {
        ProcessInfo.processInfo.environment["LOOP_LIVE_SERVER"].flatMap(ServerConfiguration.normalizedURL(from:))
    }
}
