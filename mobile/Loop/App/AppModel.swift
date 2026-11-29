import BackgroundTasks
import Foundation
import OSLog
import Observation
import UIKit

/// The app's composition root: it owns the services and the store, and coordinates between them.
@MainActor
@Observable
final class AppModel {
    /// Where remote push registration stands. Without it the app polls and posts local notifications.
    enum PushRegistration: Equatable, Sendable {
        case notRequested
        case registered
        case unavailable(String)
    }

    static let backgroundRefreshTaskID = "com.loop.app.refresh"
    /// How often the app asks for new stamps and messages while it's open.
    private static let pollingInterval: Duration = .seconds(5)

    let preferences: AppPreferences
    let router: AppRouter
    let location: LocationService
    let notifications: NotificationService
    let nearbyAlerts: NearbyAlertService
    private(set) var store: LoopStore
    private(set) var server: ServerConfiguration
    private(set) var pushRegistration: PushRegistration = .notRequested

    private let tokenStore: any DeviceTokenStore
    private let snapshots: any SnapshotStore
    private let sample: any LoopAPI
    private let makeLiveAPI: @MainActor (URL) -> any LoopAPI
    @ObservationIgnored private var pollingTask: Task<Void, Never>?
    @ObservationIgnored private var hasStarted = false
    @ObservationIgnored private var hasStartedStore = false
    @ObservationIgnored private var pushToken: String?
    /// Extra background time asked for while a nearby promotion request is out.
    @ObservationIgnored private var nearbyBackgroundTask: UIBackgroundTaskIdentifier = .invalid
    /// The server and token last sent with `PATCH /devices/me`, so it's only sent again when one changes.
    @ObservationIgnored private var syncedPushRegistration: String?
    @ObservationIgnored private let logger = Logger(subsystem: "com.loop.app", category: "app")

    init(
        preferences: AppPreferences,
        tokenStore: any DeviceTokenStore,
        snapshots: any SnapshotStore,
        sample: any LoopAPI,
        makeLiveAPI: @escaping @MainActor (URL) -> any LoopAPI
    ) {
        let router = AppRouter()
        let notifications = NotificationService { link in router.open(link) }
        let server = ServerConfiguration.resolve(override: preferences.serverAddressOverride)

        self.preferences = preferences
        self.router = router
        self.notifications = notifications
        self.tokenStore = tokenStore
        self.snapshots = snapshots
        self.sample = sample
        self.makeLiveAPI = makeLiveAPI
        self.server = server
        location = LocationService()
        nearbyAlerts = NearbyAlertService(preferences: preferences, notifications: notifications)
        store = LoopStore(
            serverURL: server.baseURL, live: makeLiveAPI(server.baseURL), sample: sample, snapshots: snapshots)
        // Looks the store up when called, because changing servers or resetting replaces it.
        nearbyAlerts.triggerPromotion = { [weak self] promotionID in
            await self?.triggerNearbyPromotion(id: promotionID)
        }
    }

    /// The model the real app runs with.
    static func live() -> AppModel {
        let tokenStore = KeychainDeviceTokenStore()
        let appVersion = AppEnvironment.appVersion
        return AppModel(
            preferences: AppPreferences(),
            tokenStore: tokenStore,
            snapshots: FileSnapshotStore(),
            sample: SampleLoopAPI(fixtures: SampleData.fixtures),
            makeLiveAPI: { LiveLoopAPI(baseURL: $0, tokenStore: tokenStore, appVersion: appVersion) })
    }

    /// A model filled with sample data that never touches the network. For previews and tests.
    static func preview(
        source: LoopStore.Source = .live,
        hasCards: Bool = true,
        defaults: UserDefaults = UserDefaults(suiteName: "loop.preview") ?? .standard
    ) -> AppModel {
        let sample = SampleLoopAPI(fixtures: SampleData.fixtures)
        let model = AppModel(
            preferences: AppPreferences(defaults: defaults),
            tokenStore: InMemoryDeviceTokenStore(),
            snapshots: InMemorySnapshotStore(),
            sample: sample,
            makeLiveAPI: { _ in sample })
        model.store.seed(
            businesses: SampleData.businesses,
            cards: hasCards ? SampleData.cards : [],
            messages: hasCards ? SampleData.messages : [],
            savings: hasCards ? SampleData.savings : .empty,
            source: source)
        return model
    }

    // MARK: - Derived data

    /// Every business, with its distance from the user filled in when location is on.
    var businesses: [BusinessSummary] {
        FeedComposer.measuring(store.businesses, from: location.coordinate)
    }

    func business(id: String) -> BusinessSummary? {
        guard let business = store.business(id: id) else { return nil }
        return FeedComposer.measuring([business], from: location.coordinate).first
    }

    var unreadMessageCount: Int {
        InboxComposer.unreadCount(in: store.messages, lastRead: preferences.lastInboxRead, now: .now)
    }

    var readyRewardCount: Int {
        store.cards.reduce(0) { $0 + $1.rewardsAvailable }
    }

    // MARK: - Lifecycle

    /// Call whenever the app comes to the foreground. The first call starts everything up.
    func activate() async {
        nearbyAlerts.isAppActive = true
        location.activate()
        location.startUpdating()
        await notifications.refreshAuthorization()

        if hasStarted {
            await refresh()
        } else {
            hasStarted = true
            nearbyAlerts.start()
            await startStoreIfNeeded()
            await updateNearbyAlertRegions()
            registerForPushIfAllowed()
        }
        startPolling()
    }

    /// Call when the app goes to the background.
    func deactivate() {
        nearbyAlerts.isAppActive = false
        location.stopUpdating()
        pollingTask?.cancel()
        pollingTask = nil
        scheduleBackgroundRefresh()
    }

    /// Reloads everything. Used by pull-to-refresh and when returning to the foreground.
    func refresh() async {
        await store.refreshAll()
        await updateNearbyAlertRegions()
        await syncPushTokenIfNeeded()
    }

    /// Runs when iOS wakes the app in the background: fetch what's new and notify about it.
    func runBackgroundRefresh() async {
        await notifications.refreshAuthorization()
        let fresh = hasStartedStore ? await store.refreshAll() : await startStoreIfNeeded()
        await postNotifications(for: fresh)
        scheduleBackgroundRefresh()
    }

    @discardableResult
    private func startStoreIfNeeded() async -> [LoopMessage] {
        guard !hasStartedStore else { return [] }
        hasStartedStore = true
        return await store.start()
    }

    // MARK: - Links

    /// Opens a `loop://` link or a tap link. Returns `false` when the link isn't one the app knows.
    @discardableResult
    func open(_ url: URL) -> Bool {
        guard let link = DeepLink(url: url) else { return false }
        router.open(link)
        return true
    }

    // MARK: - Permissions

    func requestLocationAccess() {
        location.requestWhenInUseAuthorization()
    }

    /// Shows the system notification prompt. Only call after explaining why.
    @discardableResult
    func requestNotificationAccess() async -> Bool {
        preferences.hasAskedForNotifications = true
        let isGranted = await notifications.requestAuthorization()
        registerForPushIfAllowed()
        return isGranted
    }

    /// Turns nearby alerts on or off. Turning them on asks for the permissions they need.
    func setNearbyAlertsEnabled(_ isEnabled: Bool) async {
        preferences.isNearbyAlertsEnabled = isEnabled
        if isEnabled {
            if notifications.authorization == .notDetermined {
                await requestNotificationAccess()
            }
            switch location.authorization {
            case .notDetermined:
                location.requestWhenInUseAuthorization()
            case .whenInUse:
                location.requestAlwaysAuthorization()
            case .always, .denied:
                break
            }
        }
        await updateNearbyAlertRegions()
    }

    /// Re-plans the watched regions. Call after cards, settings or the user's location change.
    func updateNearbyAlertRegions() async {
        // At launch the store is briefly empty. Planning from that would drop every watched place,
        // including the one whose region event may have just relaunched the app.
        guard store.hasLoaded else { return }
        let candidates = NearbyAlertPlanner.candidates(
            cards: store.source == .sample ? [] : store.cards,
            mutedCategories: preferences.mutedCategories,
            notifiesAboutOffers: preferences.notifiesAboutOffers,
            from: location.coordinate)
        await nearbyAlerts.update(candidates: candidates)
    }

    /// Asks the current server about a nearby promotion the user just walked into.
    ///
    /// iOS gives an app woken by a region event only a few seconds, so this asks for a little more
    /// while the request is out.
    func triggerNearbyPromotion(id: String) async -> LoopMessage? {
        endNearbyBackgroundTask()
        nearbyBackgroundTask = UIApplication.shared.beginBackgroundTask(withName: "Nearby promotion") {
            [weak self] in
            self?.endNearbyBackgroundTask()
        }
        defer { endNearbyBackgroundTask() }
        return await store.triggerNearbyPromotion(id: id)
    }

    private func endNearbyBackgroundTask() {
        guard nearbyBackgroundTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(nearbyBackgroundTask)
        nearbyBackgroundTask = .invalid
    }

    // MARK: - Push

    func didRegisterForRemoteNotifications(deviceToken: Data) async {
        pushToken = deviceToken.map { String(format: "%02x", $0) }.joined()
        pushRegistration = .registered
        await syncPushTokenIfNeeded()
    }

    /// Sends the APNs token to the current server once it's reachable.
    private func syncPushTokenIfNeeded() async {
        guard let pushToken, store.source == .live else { return }
        let registration = "\(server.baseURL.absoluteString)|\(pushToken)"
        guard syncedPushRegistration != registration else { return }
        await store.updatePushToken(pushToken)
        syncedPushRegistration = registration
    }

    func didFailToRegisterForRemoteNotifications(reason: String) {
        pushRegistration = .unavailable(reason)
    }

    /// Asks APNs for a token. Without the push entitlement this fails harmlessly and the app keeps polling.
    private func registerForPushIfAllowed() {
        guard notifications.authorization == .authorized else { return }
        UIApplication.shared.registerForRemoteNotifications()
    }

    // MARK: - Favorites and inbox

    func isFavorite(_ businessID: String) -> Bool {
        preferences.favoriteBusinessIDs.contains(businessID)
    }

    func toggleFavorite(_ businessID: String) {
        var favorites = preferences.favoriteBusinessIDs
        if favorites.contains(businessID) {
            favorites.remove(businessID)
        } else {
            favorites.insert(businessID)
        }
        preferences.favoriteBusinessIDs = favorites
    }

    func markInboxRead() {
        preferences.lastInboxRead = .now
    }

    // MARK: - Server

    /// Points the app at a different server. Returns `false` when the address isn't valid.
    func applyServerAddress(_ text: String) async -> Bool {
        guard let url = ServerConfiguration.normalizedURL(from: text) else { return false }
        preferences.serverAddressOverride = url.absoluteString
        await reconfigureServer()
        return true
    }

    /// Goes back to the server the app was built for.
    func resetServerAddress() async {
        preferences.serverAddressOverride = nil
        await reconfigureServer()
    }

    private func reconfigureServer() async {
        let resolved = ServerConfiguration.resolve(override: preferences.serverAddressOverride)
        guard resolved != server else { return }
        replaceStore(for: resolved)
        await store.start()
        await updateNearbyAlertRegions()
        await syncPushTokenIfNeeded()
    }

    private func replaceStore(for configuration: ServerConfiguration) {
        store.stop()
        server = configuration
        store = LoopStore(
            serverURL: configuration.baseURL,
            live: makeLiveAPI(configuration.baseURL),
            sample: sample,
            snapshots: snapshots)
        hasStartedStore = true
        router.reset()
    }

    /// Erases everything the app has stored on this device and starts over.
    /// The device's cards can't be recovered afterwards, because they belong to the erased device token.
    func resetAppData() async {
        pollingTask?.cancel()
        pollingTask = nil
        await nearbyAlerts.stop()
        nearbyAlerts.clearHistory()
        tokenStore.removeAll()
        await snapshots.clear()
        preferences.reset()
        // The next request registers a new device, which needs the push token sent again.
        syncedPushRegistration = nil

        replaceStore(for: ServerConfiguration.resolve(override: nil))
        await store.start()
        await syncPushTokenIfNeeded()
        startPolling()
    }

    // MARK: - Polling and notifications

    private func startPolling() {
        guard pollingTask == nil else { return }
        pollingTask = Task { [weak self] in
            while true {
                do {
                    try await Task.sleep(for: Self.pollingInterval)
                } catch {
                    // Cancelled because the app went to the background.
                    return
                }
                guard let model = self else { return }
                await model.poll()
            }
        }
    }

    private func poll() async {
        guard store.source == .live else { return }
        let fresh = await store.pollMessages()
        // Stamps land at the counter while the app is open, so keep the cards current too.
        await store.refreshCards()
        guard !fresh.isEmpty else { return }
        await store.refreshSavings()
        await postNotifications(for: fresh)
    }

    private func postNotifications(for messages: [LoopMessage]) async {
        guard !messages.isEmpty else { return }
        let settings = MessageNotificationPlanner.Settings(
            notifiesAboutUpdates: preferences.notifiesAboutUpdates,
            notifiesAboutOffers: preferences.notifiesAboutOffers,
            mutedCategories: preferences.mutedCategories)
        let categories = Dictionary(store.businesses.map { ($0.id, $0.category) }) { first, _ in first }
        let planned = MessageNotificationPlanner.notifications(
            for: messages, settings: settings, categoryByBusinessID: categories)
        for notification in planned {
            await notifications.post(notification)
        }
    }

    private func scheduleBackgroundRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: Self.backgroundRefreshTaskID)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            // Expected on the simulator and when Background App Refresh is switched off.
            logger.notice("Background refresh not scheduled: \(error.localizedDescription, privacy: .public)")
        }
    }
}
