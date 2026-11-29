import Foundation
import OSLog
import Observation

/// The app's shared data (businesses, cards, messages, savings) and where it currently comes from.
///
/// Every screen reads from here, and every API call goes through here, so one place decides
/// what happens when the server can't be reached:
/// - if live data was saved earlier, keep showing it (`.offline`) and block changes;
/// - otherwise show the bundled sample data (`.sample`) and say so.
/// Either way the store keeps retrying and switches back to `.live` on its own.
@MainActor
@Observable
final class LoopStore {
    enum Source: Equatable, Sendable {
        /// Still finding out whether the server can be reached.
        case connecting
        case live
        /// The server is unreachable. Showing data saved from the last successful refresh.
        case offline(lastUpdated: Date)
        /// No server has been reached yet. Showing the bundled sample data.
        case sample
    }

    // MARK: - State

    private(set) var source: Source = .connecting
    private(set) var businesses: [BusinessSummary] = []
    private(set) var cards: [LoyaltyCard] = []
    private(set) var messages: [LoopMessage] = []
    private(set) var savings: Savings?
    /// `true` once there is something to show, from the server, a snapshot or the sample data.
    private(set) var hasLoaded = false
    private(set) var isRefreshing = false
    /// The last refresh failure that wasn't about connectivity.
    private(set) var errorMessage: String?
    /// Why the server couldn't be reached, when it can't.
    private(set) var unreachableReason: String?
    /// Whether the server can sign Apple Wallet passes.
    private(set) var isWalletPassSigningEnabled = false

    let serverURL: URL

    private let live: any LoopAPI
    private let sample: any LoopAPI
    private let snapshots: any SnapshotStore
    private let reconnectInterval: Duration
    @ObservationIgnored private var lastLiveUpdate: Date?
    @ObservationIgnored private var reconnectTask: Task<Void, Never>?
    /// `false` until messages have been loaded once, so the first load doesn't count as "new".
    @ObservationIgnored private var hasMessageBaseline = false
    @ObservationIgnored private let logger = Logger(subsystem: "com.loop.app", category: "store")

    init(
        serverURL: URL,
        live: any LoopAPI,
        sample: any LoopAPI,
        snapshots: any SnapshotStore,
        reconnectInterval: Duration = .seconds(8)
    ) {
        self.serverURL = serverURL
        self.live = live
        self.sample = sample
        self.snapshots = snapshots
        self.reconnectInterval = reconnectInterval
    }

    // MARK: - Lookups

    func business(id: String) -> BusinessSummary? {
        businesses.first { $0.id == id }
    }

    func card(id: String) -> LoyaltyCard? {
        cards.first { $0.id == id }
    }

    func card(forBusinessID businessID: String) -> LoyaltyCard? {
        cards.first { $0.businessID == businessID }
    }

    // MARK: - Loading

    /// Shows saved data straight away, then refreshes from the server.
    /// Returns the messages that arrived since the data was last saved.
    @discardableResult
    func start() async -> [LoopMessage] {
        if let snapshot = await snapshots.load(forServer: serverURL) {
            businesses = snapshot.businesses
            cards = snapshot.cards
            messages = snapshot.messages
            savings = snapshot.savings
            lastLiveUpdate = snapshot.savedAt
            hasLoaded = true
            hasMessageBaseline = true
        }
        return await refreshAll()
    }

    /// Reloads everything. When the app isn't live, this first checks whether the server is back.
    /// Returns the messages that weren't known before this call.
    @discardableResult
    func refreshAll() async -> [LoopMessage] {
        guard !isRefreshing else { return [] }
        isRefreshing = true
        defer { isRefreshing = false }

        if source != .live {
            await connect()
        }
        async let businessesDone: Void = refreshBusinesses()
        async let cardsDone: Void = refreshCards()
        async let newMessages: [LoopMessage] = refreshMessages()
        async let savingsDone: Void = refreshSavings()
        let (_, _, fresh, _) = await (businessesDone, cardsDone, newMessages, savingsDone)

        hasLoaded = true
        await saveSnapshotIfLive()
        return source == .live ? fresh : []
    }

    func refreshBusinesses() async {
        do {
            // The caller's location never leaves the device: distances are worked out locally.
            let fetched = try await perform { try await $0.businesses(near: nil, category: nil, query: nil) }
            assign(fetched, to: \.businesses)
            syncMemberships()
            errorMessage = nil
        } catch {
            record(error)
        }
    }

    func refreshCards() async {
        do {
            let fetched = try await perform { try await $0.cards() }
            assign(CardSorter.closestToRewardFirst(fetched), to: \.cards)
            syncMemberships()
        } catch {
            record(error)
        }
    }

    func refreshSavings() async {
        do {
            let fetched = try await perform { try await $0.savings() }
            assign(fetched, to: \.savings)
        } catch {
            record(error)
        }
    }

    /// Reloads the inbox. Returns the messages that weren't known before this call.
    @discardableResult
    func refreshMessages() async -> [LoopMessage] {
        do {
            let fetched = try await perform { try await $0.messages(since: nil) }
            let knownIDs = Set(messages.map(\.id))
            let hadBaseline = hasMessageBaseline
            assign(fetched.sorted { $0.sentAt > $1.sentAt }, to: \.messages)
            hasMessageBaseline = true
            return hadBaseline ? messages.filter { !knownIDs.contains($0.id) } : []
        } catch {
            record(error)
            return []
        }
    }

    /// Asks only for messages newer than the newest one on screen. Returns the new ones.
    func pollMessages() async -> [LoopMessage] {
        guard source == .live, hasMessageBaseline else { return [] }
        do {
            let newest = messages.map(\.sentAt).max()
            let fetched = try await perform { try await $0.messages(since: newest) }
            let knownIDs = Set(messages.map(\.id))
            let fresh = fetched.filter { !knownIDs.contains($0.id) }
            guard !fresh.isEmpty else { return [] }
            messages = Array((fresh + messages).sorted { $0.sentAt > $1.sentAt }.prefix(200))
            await saveSnapshotIfLive()
            return fresh
        } catch {
            record(error)
            return []
        }
    }

    // MARK: - Details

    func businessDetail(id: String) async throws -> BusinessDetail {
        let detail = try await perform { try await $0.business(id: id, near: nil) }
        if let index = businesses.firstIndex(where: { $0.id == id }) {
            businesses[index] = detail.summary
        }
        return detail
    }

    func cardDetail(id: String) async throws -> CardDetail {
        let detail = try await perform { try await $0.cardDetail(id: id) }
        upsert(detail.card)
        return detail
    }

    /// The signed Apple Wallet pass for a card.
    func passData(cardID: String) async throws -> Data {
        try await perform { try await $0.pass(cardID: cardID) }
    }

    // MARK: - Changes

    @discardableResult
    func join(businessID: String, marketingOptIn: Bool) async throws -> LoyaltyCard {
        let card = try await perform { try await $0.join(businessID: businessID, marketingOptIn: marketingOptIn) }
        upsert(card)
        await saveSnapshotIfLive()
        return card
    }

    func leave(cardID: String) async throws {
        try await perform { try await $0.leave(cardID: cardID) }
        cards.removeAll { $0.id == cardID }
        messages.removeAll { $0.cardID == cardID }
        syncMemberships()
        await saveSnapshotIfLive()
    }

    @discardableResult
    func setMarketingOptIn(cardID: String, isOptedIn: Bool) async throws -> LoyaltyCard {
        let card = try await perform { try await $0.setMarketingOptIn(cardID: cardID, isOptedIn: isOptedIn) }
        upsert(card)
        await saveSnapshotIfLive()
        return card
    }

    /// Hands a tap link to the server and folds the updated card back into the store.
    func submitTap(url: URL) async throws -> TapResult {
        let result = try await perform { try await $0.submitTap(url: url) }
        if let card = result.card {
            upsert(card)
            await saveSnapshotIfLive()
        }
        return result
    }

    /// Finishes a tap that found a reward waiting, and folds the updated card back into the store.
    func completeTap(session: String, action: TapResult.Completion) async throws -> TapResult {
        let result = try await perform { try await $0.completeTap(session: session, action: action) }
        if let card = result.card {
            upsert(card)
            await saveSnapshotIfLive()
        }
        return result
    }

    /// Tells the server where to send pushes for this install. Failures are reported, not thrown.
    func updatePushToken(_ pushToken: String?) async {
        guard source == .live else { return }
        do {
            try await perform { try await $0.updatePushToken(pushToken) }
        } catch {
            record(error)
        }
    }

    /// Tells the server the user walked into one of a nearby promotion's spots, and returns the
    /// message to show, or `nil` when nothing should be shown.
    ///
    /// Only the promotion's id is sent, never a location. The message is added to the inbox right
    /// away, so the next refresh doesn't count it as new. Failures (offline, a promotion that no
    /// longer exists, too many calls) just mean no alert: they aren't shown as an error, because
    /// the user didn't ask for anything. A request that gets no answer at all is sent once more:
    /// the server may have sent the message already, and answers a repeat the same day with it.
    func triggerNearbyPromotion(id: String) async -> LoopMessage? {
        let result: NearbyPromotionTrigger
        do {
            switch source {
            case .sample:
                // Sample data is never the user's own, so it never alerts.
                return nil
            case .connecting, .offline:
                // A region event can relaunch the app in the background before the store has
                // started, or wake it while the store still thinks the server is away. Ask the
                // server directly, without switching to sample or saved data on a failure.
                result = try await Self.askingAgainIfUnanswered { [live] in
                    try await live.triggerNearbyPromotion(id: id)
                }
            case .live:
                result = try await perform { api in
                    try await Self.askingAgainIfUnanswered { try await api.triggerNearbyPromotion(id: id) }
                }
            }
        } catch {
            logger.notice(
                "Nearby promotion \(id, privacy: .public) not triggered: \(String(describing: error), privacy: .public)"
            )
            return nil
        }
        guard let message = result.message else {
            logger.notice(
                "Nearby promotion \(id, privacy: .public) not shown: \(result.reason ?? "no reason", privacy: .public)")
            return nil
        }
        if !messages.contains(where: { $0.id == message.id }) {
            messages = Array(([message] + messages).sorted { $0.sentAt > $1.sentAt }.prefix(200))
            await saveSnapshotIfLive()
        }
        return message
    }

    /// Sends a request once more when it got no answer at all, for example because it timed out.
    ///
    /// Only for requests the server treats as idempotent: it may have handled the first one and
    /// only the answer got lost. An HTTP error is an answer, so it isn't sent again.
    private nonisolated static func askingAgainIfUnanswered<Value: Sendable>(
        _ request: @Sendable () async throws -> Value
    ) async throws -> Value {
        do {
            return try await request()
        } catch let error where isUnanswered(error) {
            return try await request()
        }
    }

    /// Whether a request failed in transit, rather than with an answer from the server.
    nonisolated static func isUnanswered(_ error: any Error) -> Bool {
        if let apiError = error as? APIError {
            return apiError.isUnreachable
        }
        if let urlError = error as? URLError {
            return [.timedOut, .networkConnectionLost, .cannotConnectToHost].contains(urlError.code)
        }
        return false
    }

    /// Stops background work. Call before replacing the store.
    func stop() {
        reconnectTask?.cancel()
        reconnectTask = nil
    }

    /// Fills the store without any network calls. For previews and tests.
    func seed(
        businesses: [BusinessSummary],
        cards: [LoyaltyCard],
        messages: [LoopMessage],
        savings: Savings?,
        source: Source
    ) {
        self.businesses = businesses
        self.cards = CardSorter.closestToRewardFirst(cards)
        self.messages = messages.sorted { $0.sentAt > $1.sentAt }
        self.savings = savings
        self.source = source
        hasLoaded = true
        hasMessageBaseline = true
        syncMemberships()
    }

    // MARK: - Source handling

    /// Runs one API call against whichever backend is current, and reacts if the server went away.
    private func perform<Value: Sendable>(
        _ operation: @Sendable (any LoopAPI) async throws -> Value
    ) async throws -> Value {
        switch source {
        case .sample:
            return try await operation(sample)
        case .offline:
            throw APIError.offline
        case .connecting, .live:
            do {
                return try await operation(live)
            } catch let error as APIError where error.isUnreachable {
                await disconnect(reason: Self.connectionFailureReason(for: error))
                if source == .sample {
                    return try await operation(sample)
                }
                throw APIError.offline
            }
        }
    }

    /// Asks the server whether it's there. Failing that, falls back to saved or sample data.
    private func connect() async {
        do {
            let health = try await live.health()
            becomeLive(health)
        } catch is CancellationError {
            return
        } catch {
            await disconnect(reason: Self.connectionFailureReason(for: error))
        }
    }

    /// Explains a failed connection. A server that answers without speaking the Loop API counts as failed too.
    static func connectionFailureReason(for error: any Error) -> String {
        if let apiError = error as? APIError, case .unreachable(let message) = apiError {
            return message
        }
        return "Something answered at that address, but not a Loop server. (\(error.localizedDescription))"
    }

    private func becomeLive(_ health: HealthStatus) {
        if source == .sample {
            // Sample data must never be mistaken for the user's real cards.
            businesses = []
            cards = []
            messages = []
            savings = nil
            hasLoaded = false
            hasMessageBaseline = false
        }
        isWalletPassSigningEnabled = health.walletPassesEnabled
        source = .live
        unreachableReason = nil
        errorMessage = nil
    }

    private func disconnect(reason: String) async {
        unreachableReason = reason
        if let lastLiveUpdate {
            source = .offline(lastUpdated: lastLiveUpdate)
        } else if source != .sample {
            source = .sample
            await loadSampleData()
        }
        startReconnecting()
    }

    private func loadSampleData() async {
        do {
            businesses = try await sample.businesses(near: nil, category: nil, query: nil)
            cards = CardSorter.closestToRewardFirst(try await sample.cards())
            messages = try await sample.messages(since: nil)
            savings = try await sample.savings()
            hasLoaded = true
            hasMessageBaseline = true
            errorMessage = nil
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func startReconnecting() {
        guard reconnectTask == nil else { return }
        reconnectTask = Task { [weak self, reconnectInterval] in
            var isDone = false
            while !isDone {
                do {
                    try await Task.sleep(for: reconnectInterval)
                } catch {
                    // Cancelled by `stop()`, which already cleared `reconnectTask`.
                    return
                }
                guard let store = self else { return }
                isDone = await store.reconnectIfPossible()
            }
            self?.reconnectTask = nil
        }
    }

    /// One reconnect attempt. Returns `true` when the loop should stop.
    private func reconnectIfPossible() async -> Bool {
        guard source != .live else { return true }
        do {
            let health = try await live.health()
            becomeLive(health)
        } catch {
            unreachableReason = Self.connectionFailureReason(for: error)
            return false
        }
        await refreshAll()
        return true
    }

    // MARK: - Bookkeeping

    private func record(_ error: any Error) {
        if error is CancellationError { return }
        if let apiError = error as? APIError, apiError == .offline { return }
        errorMessage = error.localizedDescription
    }

    private func upsert(_ card: LoyaltyCard) {
        var updated = cards.filter { $0.id != card.id }
        updated.append(card)
        cards = CardSorter.closestToRewardFirst(updated)
        syncMemberships()
    }

    /// Keeps the membership shown on each business in step with the cards.
    private func syncMemberships() {
        let synced = businesses.map { business in
            var business = business
            business.membership = cards.first { $0.businessID == business.id }.map {
                MembershipSummary(
                    cardID: $0.id,
                    stamps: $0.stamps,
                    stampsRequired: $0.stampsRequired,
                    rewardsAvailable: $0.rewardsAvailable)
            }
            return business
        }
        assign(synced, to: \.businesses)
    }

    /// Writes a value only when it changed, so polling doesn't redraw screens that show the same data.
    private func assign<Value: Equatable>(_ value: Value, to keyPath: ReferenceWritableKeyPath<LoopStore, Value>) {
        if self[keyPath: keyPath] != value {
            self[keyPath: keyPath] = value
        }
    }

    private func saveSnapshotIfLive() async {
        guard source == .live, errorMessage == nil else { return }
        let savedAt = Date.now
        lastLiveUpdate = savedAt
        await snapshots.save(
            StoreSnapshot(
                serverURL: serverURL.absoluteString,
                savedAt: savedAt,
                businesses: businesses,
                cards: cards,
                messages: messages,
                savings: savings))
    }
}
