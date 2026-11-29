import CoreLocation
import OSLog
import Observation

/// Watches regions around businesses and posts a local notification when the user walks into one.
///
/// Everything happens on the device. Which regions to watch comes from `NearbyAlertPlanner`, and
/// whether an alert is actually posted is decided by `NearbyAlertPolicy`.
@MainActor
@Observable
final class NearbyAlertService {
    static let monitorName = "LoopNearbyAlerts"
    /// Roughly a two-minute walk.
    static let regionRadiusMeters: CLLocationDistance = 150

    private enum Key {
        static let candidates = "loop.nearbyAlertCandidates"
        static let history = "loop.nearbyAlertHistory"
    }

    /// The businesses currently being watched.
    private(set) var monitoredBusinessIDs: Set<String> = []
    /// Why iOS says it isn't watching those places, when it isn't. `nil` while monitoring works.
    private(set) var monitoringProblem: String?
    /// Set by the app as it moves between foreground and background.
    @ObservationIgnored var isAppActive = true

    @ObservationIgnored private let preferences: AppPreferences
    @ObservationIgnored private let notifications: NotificationService
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let policy: NearbyAlertPolicy
    /// Opening the monitor is asynchronous, so the pending result is shared by everyone who asks.
    @ObservationIgnored private var monitorTask: Task<CLMonitor, Never>?
    @ObservationIgnored private var eventsTask: Task<Void, Never>?
    @ObservationIgnored private let logger = Logger(subsystem: "com.loop.app", category: "nearby")

    init(
        preferences: AppPreferences,
        notifications: NotificationService,
        defaults: UserDefaults = .standard,
        policy: NearbyAlertPolicy = NearbyAlertPolicy()
    ) {
        self.preferences = preferences
        self.notifications = notifications
        self.defaults = defaults
        self.policy = policy
    }

    /// Starts listening for region events. Call at every launch while the feature is on, because
    /// iOS relaunches the app in the background to deliver them.
    func start() {
        guard preferences.isNearbyAlertsEnabled, eventsTask == nil else { return }
        eventsTask = Task { [weak self] in
            guard let monitor = await self?.sharedMonitor() else { return }
            do {
                for try await event in await monitor.events {
                    let description = Self.describe(event)
                    let problem = event.state == .unmonitored ? Self.problem(for: event) : nil
                    let isMonitored = event.state == .satisfied || event.state == .unsatisfied
                    self?.record(
                        description: description, identifier: event.identifier, problem: problem,
                        isMonitored: isMonitored)
                    if event.state == .satisfied {
                        await self?.handleEntry(businessID: event.identifier, at: event.date)
                    }
                }
            } catch {
                self?.logger.error("Region monitoring stopped: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    /// Replaces the watched regions with the given candidates.
    func update(candidates: [NearbyAlertCandidate]) async {
        guard preferences.isNearbyAlertsEnabled else {
            await stop()
            return
        }
        start()
        let monitor = await sharedMonitor()
        let wanted = Dictionary(candidates.map { ($0.businessID, $0) }) { first, _ in first }
        if Set(wanted.keys) == monitoredBusinessIDs, Set(wanted.values) == Set(storedCandidates()) {
            await refreshMonitoringProblem(using: monitor)
            return
        }
        let existing = Set(await monitor.identifiers)

        for identifier in existing where wanted[identifier] == nil {
            await monitor.remove(identifier)
        }
        for (identifier, candidate) in wanted where !existing.contains(identifier) {
            let condition = CLMonitor.CircularGeographicCondition(
                center: candidate.coordinate.clLocationCoordinate, radius: Self.regionRadiusMeters)
            await monitor.add(condition, identifier: identifier, assuming: .unsatisfied)
        }
        store(Array(wanted.values))
        monitoredBusinessIDs = Set(wanted.keys)
        logger.debug("Watching \(wanted.count) places for nearby alerts")
        await refreshMonitoringProblem(using: monitor)
    }

    /// Asks iOS whether the watched places are really being monitored, so Settings can say when they aren't.
    private func refreshMonitoringProblem(using monitor: CLMonitor) async {
        var problem: String?
        for identifier in monitoredBusinessIDs {
            if let event = await monitor.record(for: identifier)?.lastEvent, event.state == .unmonitored {
                problem = Self.problem(for: event)
                break
            }
        }
        monitoringProblem = problem
    }

    /// Stops watching every region and forgets the saved candidates.
    func stop() async {
        eventsTask?.cancel()
        eventsTask = nil
        if preferences.isNearbyAlertsEnabled || monitorTask != nil || !monitoredBusinessIDs.isEmpty {
            let monitor = await sharedMonitor()
            for identifier in await monitor.identifiers {
                await monitor.remove(identifier)
            }
        }
        defaults.removeObject(forKey: Key.candidates)
        monitoredBusinessIDs = []
        monitoringProblem = nil
    }

    /// Forgets which businesses have already alerted. Used when the app's data is reset.
    func clearHistory() {
        defaults.removeObject(forKey: Key.history)
    }

    // MARK: - Events

    private func handleEntry(businessID: String, at date: Date) async {
        guard let candidate = storedCandidates().first(where: { $0.businessID == businessID }) else { return }

        var history = storedHistory()
        let decision = policy.decision(
            forBusinessID: businessID,
            at: date,
            history: history,
            calendar: .current,
            isEnabled: preferences.isNearbyAlertsEnabled,
            isAppActive: isAppActive)
        guard decision == .deliver else {
            logger.notice(
                "Nearby alert for \(businessID, privacy: .public) not posted: \(String(describing: decision), privacy: .public)"
            )
            return
        }

        await notifications.refreshAuthorization()
        guard notifications.authorization == .authorized else {
            logger.notice("Nearby alert for \(businessID, privacy: .public) not posted: notifications are off")
            return
        }

        history.record(businessID: businessID, at: date)
        history.removeEntries(before: date.addingTimeInterval(-7 * 86_400))
        store(history)
        await notifications.post(candidate.notification)
        logger.notice("Posted nearby alert for \(businessID, privacy: .public)")
    }

    private func record(description: String, identifier: String, problem: String?, isMonitored: Bool) {
        logger.debug("Region event for \(identifier, privacy: .public): \(description, privacy: .public)")
        if let problem {
            monitoringProblem = problem
        } else if isMonitored {
            monitoringProblem = nil
        }
    }

    /// Why a place isn't being monitored, in words for the Settings screen.
    private nonisolated static func problem(for event: CLMonitor.Event) -> String {
        if event.conditionUnsupported { return "this device can't watch places (the simulator can't)" }
        if event.authorizationDeniedGlobally { return "Location Services are turned off" }
        if event.authorizationDenied { return "location is turned off for Loop" }
        if event.authorizationRestricted { return "location is restricted on this device" }
        if event.accuracyLimited { return "Precise Location is turned off for Loop" }
        if event.insufficientlyInUse { return "location is only allowed while Loop is open" }
        if event.conditionLimitExceeded { return "too many places are being watched" }
        return "iOS didn't give a reason"
    }

    /// The event's state plus any reason iOS gives for not monitoring, for the debug log.
    private nonisolated static func describe(_ event: CLMonitor.Event) -> String {
        let state =
            switch event.state {
            case .satisfied: "inside"
            case .unsatisfied: "outside"
            case .unmonitored: "not monitored"
            case .unknown: "unknown"
            @unknown default: "unrecognized"
            }
        let reasons: [(Bool, String)] = [
            (event.authorizationDenied, "location denied"),
            (event.authorizationDeniedGlobally, "location services off"),
            (event.authorizationRestricted, "location restricted"),
            (event.insufficientlyInUse, "app not in use"),
            (event.accuracyLimited, "precise location off"),
            (event.conditionUnsupported, "condition unsupported"),
            (event.conditionLimitExceeded, "too many conditions"),
            (event.persistenceUnavailable, "persistence unavailable"),
            (event.serviceSessionRequired, "service session required"),
            (event.authorizationRequestInProgress, "authorization in progress"),
        ]
        let active = reasons.filter(\.0).map(\.1)
        return active.isEmpty ? state : "\(state) (\(active.joined(separator: ", ")))"
    }

    // MARK: - Storage

    /// Core Location allows only one open monitor per name, so every caller shares this one.
    /// Opening it twice, even from two callers that overlap, is an error.
    private func sharedMonitor() async -> CLMonitor {
        if let monitorTask {
            return await monitorTask.value
        }
        let task = Task {
            await CLMonitor(Self.monitorName)
        }
        monitorTask = task
        return await task.value
    }

    private func storedCandidates() -> [NearbyAlertCandidate] {
        guard let data = defaults.data(forKey: Key.candidates) else { return [] }
        return (try? JSONDecoder().decode([NearbyAlertCandidate].self, from: data)) ?? []
    }

    private func store(_ candidates: [NearbyAlertCandidate]) {
        do {
            defaults.set(try JSONEncoder().encode(candidates), forKey: Key.candidates)
        } catch {
            logger.error("Couldn't save nearby alert candidates: \(error.localizedDescription, privacy: .public)")
        }
    }

    private func storedHistory() -> NearbyAlertHistory {
        guard let data = defaults.data(forKey: Key.history) else { return NearbyAlertHistory() }
        return (try? JSONDecoder().decode(NearbyAlertHistory.self, from: data)) ?? NearbyAlertHistory()
    }

    private func store(_ history: NearbyAlertHistory) {
        do {
            defaults.set(try JSONEncoder().encode(history), forKey: Key.history)
        } catch {
            logger.error("Couldn't save nearby alert history: \(error.localizedDescription, privacy: .public)")
        }
    }
}
