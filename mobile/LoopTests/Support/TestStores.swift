import Foundation

@testable import Loop

/// Ready-made stores for view model tests.
@MainActor
enum TestStores {
    static let serverURL = URL(string: "http://localhost:3000") ?? URL(filePath: "/")

    /// A live store backed by a fake server that starts with the bundled sample data.
    static func live() async throws -> (store: LoopStore, server: SwitchableLoopAPI) {
        let fixtures = try SampleFixtures.load()
        let server = SwitchableLoopAPI(fixtures: fixtures)
        let store = LoopStore(
            serverURL: serverURL,
            live: server,
            sample: SampleLoopAPI(fixtures: fixtures),
            snapshots: InMemorySnapshotStore(),
            reconnectInterval: .seconds(60))
        await store.start()
        return (store, server)
    }
}
