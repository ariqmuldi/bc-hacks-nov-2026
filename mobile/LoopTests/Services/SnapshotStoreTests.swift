import Foundation
import Testing

@testable import Loop

struct SnapshotStoreTests {
    private let serverURL = URL(string: "http://localhost:3000") ?? URL(filePath: "/")

    private func makeSnapshot(server: String) -> StoreSnapshot {
        let business = TestData.business()
        return StoreSnapshot(
            serverURL: server,
            savedAt: TestData.now,
            businesses: [business],
            cards: [TestData.card(business: business, rewards: [TestData.reward()])],
            messages: [TestData.message()],
            savings: Savings(
                currency: "CAD", totalSavedCents: 500, thisMonthCents: 0, rewardsRedeemed: 1, byBusiness: []))
    }

    @Test func savesAndLoadsFromDisk() async throws {
        let fileURL = URL.temporaryDirectory.appending(path: "loop-tests-\(UUID().uuidString)/snapshot.json")
        let store = FileSnapshotStore(fileURL: fileURL)
        #expect(await store.load(forServer: serverURL) == nil)

        let snapshot = makeSnapshot(server: serverURL.absoluteString)
        await store.save(snapshot)
        #expect(await store.load(forServer: serverURL) == snapshot)

        // A second store pointed at the same file sees the same data, like the next app launch.
        #expect(await FileSnapshotStore(fileURL: fileURL).load(forServer: serverURL) == snapshot)

        await store.clear()
        #expect(await store.load(forServer: serverURL) == nil)
    }

    @Test func aSnapshotFromAnotherServerIsNotReturned() async throws {
        let fileURL = URL.temporaryDirectory.appending(path: "loop-tests-\(UUID().uuidString)/snapshot.json")
        let store = FileSnapshotStore(fileURL: fileURL)
        await store.save(makeSnapshot(server: "https://elsewhere.example"))
        #expect(await store.load(forServer: serverURL) == nil)
        await store.clear()
    }

    @Test func anUnreadableFileIsTreatedAsNoSnapshot() async throws {
        let directory = URL.temporaryDirectory.appending(path: "loop-tests-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let fileURL = directory.appending(path: "snapshot.json")
        try Data("not json".utf8).write(to: fileURL)

        let store = FileSnapshotStore(fileURL: fileURL)
        #expect(await store.load(forServer: serverURL) == nil)
        await store.clear()
    }
}
