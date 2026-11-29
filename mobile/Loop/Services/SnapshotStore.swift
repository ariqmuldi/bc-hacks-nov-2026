import Foundation
import OSLog

/// Saves and restores the last live data.
protocol SnapshotStore: Sendable {
    func load(forServer serverURL: URL) async -> StoreSnapshot?
    func save(_ snapshot: StoreSnapshot) async
    func clear() async
}

/// Keeps the snapshot as a JSON file in Application Support.
actor FileSnapshotStore: SnapshotStore {
    static var defaultFileURL: URL {
        URL.applicationSupportDirectory.appending(path: "Loop", directoryHint: .isDirectory)
            .appending(path: "snapshot.json")
    }

    private let fileURL: URL
    private let logger = Logger(subsystem: "com.loop.app", category: "snapshot")

    init(fileURL: URL = FileSnapshotStore.defaultFileURL) {
        self.fileURL = fileURL
    }

    func load(forServer serverURL: URL) async -> StoreSnapshot? {
        guard let data = try? Data(contentsOf: fileURL) else { return nil }
        do {
            let snapshot = try LoopJSON.makeDecoder().decode(StoreSnapshot.self, from: data)
            return snapshot.serverURL == serverURL.absoluteString ? snapshot : nil
        } catch {
            // A snapshot written by an older build is just a cache miss.
            logger.notice("Ignoring unreadable snapshot: \(error.localizedDescription, privacy: .public)")
            return nil
        }
    }

    func save(_ snapshot: StoreSnapshot) async {
        do {
            try FileManager.default.createDirectory(
                at: fileURL.deletingLastPathComponent(), withIntermediateDirectories: true)
            let data = try LoopJSON.makeEncoder().encode(snapshot)
            try data.write(to: fileURL, options: [.atomic])
        } catch {
            logger.error("Couldn't save snapshot: \(error.localizedDescription, privacy: .public)")
        }
    }

    func clear() async {
        guard FileManager.default.fileExists(atPath: fileURL.path()) else { return }
        do {
            try FileManager.default.removeItem(at: fileURL)
        } catch {
            logger.error("Couldn't delete snapshot: \(error.localizedDescription, privacy: .public)")
        }
    }
}

/// Keeps the snapshot in memory. Used by previews and tests.
actor InMemorySnapshotStore: SnapshotStore {
    private var snapshot: StoreSnapshot?

    init(snapshot: StoreSnapshot? = nil) {
        self.snapshot = snapshot
    }

    func load(forServer serverURL: URL) async -> StoreSnapshot? {
        guard let snapshot, snapshot.serverURL == serverURL.absoluteString else { return nil }
        return snapshot
    }

    func save(_ snapshot: StoreSnapshot) async {
        self.snapshot = snapshot
    }

    func clear() async {
        snapshot = nil
    }
}
