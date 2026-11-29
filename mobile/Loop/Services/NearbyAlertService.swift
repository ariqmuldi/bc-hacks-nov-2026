import CoreLocation
import OSLog
import Observation
import UIKit

/// Watches regions around businesses and the spots of nearby promotions, and posts a local
/// notification when the user walks into one.
///
/// Where the user is never leaves the device. Which regions to watch comes from
/// `NearbyAlertPlanner`, and whether an alert is posted is decided by `NearbyAlertPolicy`. For a
/// nearby promotion the app then tells the server which promotion fired (only its id), and the
/// server answers with the message to show or a reason to show nothing.
@MainActor
@Observable
final class NearbyAlertService {
    /// Asks the server about a nearby promotion and returns the message to show, if any.
    typealias PromotionTrigger = @MainActor (_ promotionID: String) async -> LoopMessage?

    static let monitorName = "LoopNearbyAlerts"

    private enum Key {
        static let candidates = "loop.nearbyAlertCandidates"
        static let history = "loop.nearbyAlertHistory"
    }

    /// The regions currently being watched: one per business, plus one per promotion spot.
    private(set) var monitoredRegionIDs: Set<String> = []
    /// Why iOS says it isn't watching those places, when it isn't. `nil` while monitoring works.
    private(set) var monitoringProblem: String?
    /// Set by the app once it has a store. Called when the user walks into a promotion's spot.
    @ObservationIgnored var triggerPromotion: PromotionTrigger?

    @ObservationIgnored private let preferences: AppPreferences
    @ObservationIgnored private let notifications: any LocalNotificationPosting
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private let policy: NearbyAlertPolicy
    /// The calendar to read "today" and quiet hours in, asked for at each entry.
    @ObservationIgnored private let currentCalendar: @MainActor () -> Calendar
    /// Whether the user is looking at the app right now. Asked at each entry, because iOS can
    /// relaunch a closed app in the background for a region event, and then no screen is active.
    @ObservationIgnored private let isAppInForeground: @MainActor () -> Bool
    /// Opening the monitor is asynchronous, so the pending result is shared by everyone who asks.
    @ObservationIgnored private var monitorTask: Task<CLMonitor, Never>?
    @ObservationIgnored private var eventsTask: Task<Void, Never>?
    /// Businesses whose entry is being handled, so two of their regions firing together alert once.
    @ObservationIgnored private var businessesInFlight: Set<String> = []
    /// The last change to the watched regions. Each change waits for the one before it, because
    /// changes await Core Location and would otherwise interleave.
    @ObservationIgnored private var lastRegionChange: Task<Void, Never>?
    /// Counts calls to `update(candidates:)` and `stop()`, so an update that a newer call has
    /// replaced while it waited its turn is skipped.
    @ObservationIgnored private var regionChangeGeneration = 0
    @ObservationIgnored private let logger = Logger(subsystem: "com.loop.app", category: "nearby")

    init(
        preferences: AppPreferences,
        notifications: any LocalNotificationPosting,
        defaults: UserDefaults = .standard,
        policy: NearbyAlertPolicy = NearbyAlertPolicy(),
        currentCalendar: @escaping @MainActor () -> Calendar = { .current },
        isAppInForeground: @escaping @MainActor () -> Bool = { UIApplication.shared.applicationState == .active }
    ) {
        self.preferences = preferences
        self.notifications = notifications
        self.defaults = defaults
        self.policy = policy
        self.currentCalendar = currentCalendar
        self.isAppInForeground = isAppInForeground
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
                        await self?.handleEntry(identifier: event.identifier, at: event.date)
                    }
                }
            } catch {
                self?.logger.error("Region monitoring stopped: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    /// Replaces the watched regions with the given candidates.
    ///
    /// Calls run one at a time, in order. A call that a newer `update` or `stop` replaces while it
    /// waits its turn does nothing.
    func update(candidates: [NearbyAlertCandidate]) async {
        regionChangeGeneration += 1
        let generation = regionChangeGeneration
        await afterEarlierRegionChanges { [weak self] in
            guard let self, generation == self.regionChangeGeneration else { return }
            await self.replaceRegions(with: candidates)
        }
    }

    private func replaceRegions(with candidates: [NearbyAlertCandidate]) async {
        guard preferences.isNearbyAlertsEnabled else {
            await removeAllRegions()
            return
        }
        start()
        let monitor = await sharedMonitor()
        var seen = Set<String>()
        let wanted = candidates.filter { seen.insert($0.regionID).inserted }
        let wantedIDs = Set(wanted.map(\.regionID))
        let stored = storedCandidates()
        // Compare with what Core Location really watches, not with what was last asked for.
        let existing = Set(await monitor.identifiers)
        if wantedIDs == existing, Set(wanted) == Set(stored) {
            monitoredRegionIDs = wantedIDs
            await refreshMonitoringProblem(using: monitor)
            return
        }
        let changes = NearbyAlertPlanner.regionChanges(stored: stored, monitored: existing, wanted: wanted)

        for identifier in changes.removals {
            await monitor.remove(identifier)
        }
        for candidate in changes.additions {
            let condition = CLMonitor.CircularGeographicCondition(
                center: candidate.coordinate.clLocationCoordinate, radius: candidate.radiusMeters)
            await monitor.add(condition, identifier: candidate.regionID, assuming: .unsatisfied)
        }
        store(wanted)
        monitoredRegionIDs = wantedIDs
        logger.debug(
            "Watching \(wanted.count) places for nearby alerts (\(changes.removals.count) removed, \(changes.additions.count) added)"
        )
        await refreshMonitoringProblem(using: monitor)
    }

    /// Runs a change to the watched regions once every earlier change has finished.
    private func afterEarlierRegionChanges(_ change: @escaping @MainActor @Sendable () async -> Void) async {
        let earlier = lastRegionChange
        let task = Task { @MainActor in
            await earlier?.value
            await change()
        }
        lastRegionChange = task
        await task.value
    }

    /// Asks iOS whether the watched places are really being monitored, so Settings can say when they aren't.
    private func refreshMonitoringProblem(using monitor: CLMonitor) async {
        var problem: String?
        for identifier in monitoredRegionIDs {
            if let event = await monitor.record(for: identifier)?.lastEvent, event.state == .unmonitored {
                problem = Self.problem(for: event)
                break
            }
        }
        monitoringProblem = problem
    }

    /// Stops watching every region and forgets the saved candidates.
    func stop() async {
        regionChangeGeneration += 1
        await afterEarlierRegionChanges { [weak self] in
            await self?.removeAllRegions()
        }
    }

    private func removeAllRegions() async {
        eventsTask?.cancel()
        eventsTask = nil
        if preferences.isNearbyAlertsEnabled || monitorTask != nil || !monitoredRegionIDs.isEmpty {
            let monitor = await sharedMonitor()
            for identifier in await monitor.identifiers {
                await monitor.remove(identifier)
            }
        }
        defaults.removeObject(forKey: Key.candidates)
        monitoredRegionIDs = []
        monitoringProblem = nil
    }

    /// Forgets which businesses have already alerted. Used when the app's data is reset.
    func clearHistory() {
        defaults.removeObject(forKey: Key.history)
    }

    // MARK: - Events

    private func handleEntry(identifier: String, at date: Date) async {
        guard let candidate = storedCandidates().first(where: { $0.regionID == identifier }) else {
            logger.notice("Region \(identifier, privacy: .public) entered, but it isn't a watched place any more")
            return
        }
        await handleEntry(into: candidate, at: date)
    }

    /// Decides whether walking into a watched place posts an alert, and posts it.
    /// Internal so tests can drive it without Core Location.
    func handleEntry(into candidate: NearbyAlertCandidate, at date: Date) async {
        let identifier = candidate.regionID
        let businessID = candidate.businessID
        let calendar = currentCalendar()
        // Two regions of one business (its shop and a promotion spot, or two spots) can fire together.
        guard businessesInFlight.insert(businessID).inserted else {
            logger.notice("Nearby alert for \(businessID, privacy: .public) not posted: already handling one")
            return
        }
        defer { businessesInFlight.remove(businessID) }

        let decision = policy.decision(
            forBusinessID: businessID,
            at: date,
            history: storedHistory(),
            calendar: calendar,
            isEnabled: preferences.isNearbyAlertsEnabled,
            isAppActive: isAppInForeground(),
            respectsQuietHours: candidate.reason.followsPhoneQuietHours)
        guard decision == .deliver else {
            logger.notice(
                "Nearby alert for \(businessID, privacy: .public) not posted: \(String(describing: decision), privacy: .public)"
            )
            return
        }

        if case .promotion(let promotionID, let activeHours) = candidate.reason {
            if let activeHours, !activeHours.contains(date) {
                logger.notice("Nearby promotion \(promotionID, privacy: .public) not triggered: outside its hours")
                return
            }
            // The server records a message and counts it against its caps, so don't ask it at all.
            guard preferences.notifiesAboutOffers else {
                logger.notice(
                    "Nearby promotion \(promotionID, privacy: .public) not triggered: offer notifications are off")
                return
            }
        }

        await notifications.refreshAuthorization()
        guard notifications.authorization == .authorized else {
            logger.notice("Nearby alert for \(businessID, privacy: .public) not posted: notifications are off")
            return
        }

        let notification: LocalNotification
        switch candidate.reason {
        case .promotion(let promotionID, _):
            guard let triggerPromotion else {
                logger.error("Nearby promotion \(promotionID, privacy: .public) not triggered: no store yet")
                return
            }
            guard let message = await triggerPromotion(promotionID) else {
                logger.notice("Nearby promotion \(promotionID, privacy: .public) not shown: the server said no")
                return
            }
            notification = MessageNotificationPlanner.notification(for: message)
        case .rewardWaiting, .closeToReward, .offer:
            guard let local = candidate.notification else { return }
            notification = local
        }

        // Read the history again: it may have changed while waiting for the server.
        var history = storedHistory()
        history.record(businessID: businessID, at: date)
        history.removeEntries(before: date.addingTimeInterval(-7 * 86_400))
        store(history)
        await notifications.post(notification)
        logger.notice(
            "Posted nearby alert for \(businessID, privacy: .public) from region \(identifier, privacy: .public)")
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
