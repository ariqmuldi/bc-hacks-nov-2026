import Foundation

@testable import Loop

/// A fake server for store tests: it answers from a `SampleLoopAPI`, and can be switched "off" to
/// behave like a server that can't be reached.
actor SwitchableLoopAPI: LoopAPI {
    private let backing: SampleLoopAPI
    private var isReachable: Bool
    private var extraMessages: [LoopMessage] = []
    private(set) var healthCheckCount = 0

    init(fixtures: SampleFixtures, isReachable: Bool = true) {
        backing = SampleLoopAPI(fixtures: fixtures)
        self.isReachable = isReachable
    }

    func setReachable(_ isReachable: Bool) {
        self.isReachable = isReachable
    }

    /// Makes a message appear in later `messages(since:)` calls, as if a business had just sent it.
    func deliver(_ message: LoopMessage) {
        extraMessages.append(message)
    }

    private func requireReachable() throws {
        if !isReachable {
            throw APIError.unreachable("Could not connect to the server.")
        }
    }

    func health() async throws -> HealthStatus {
        healthCheckCount += 1
        try requireReachable()
        return HealthStatus(ok: true, name: "loop", version: "test", walletPassesEnabled: true)
    }

    func businesses(
        near coordinate: Coordinate?, category: BusinessCategory?, query: String?
    ) async throws -> [BusinessSummary] {
        try requireReachable()
        return try await backing.businesses(near: coordinate, category: category, query: query)
    }

    func business(id: String, near coordinate: Coordinate?) async throws -> BusinessDetail {
        try requireReachable()
        return try await backing.business(id: id, near: coordinate)
    }

    func join(businessID: String, marketingOptIn: Bool) async throws -> LoyaltyCard {
        try requireReachable()
        return try await backing.join(businessID: businessID, marketingOptIn: marketingOptIn)
    }

    func cards() async throws -> [LoyaltyCard] {
        try requireReachable()
        return try await backing.cards()
    }

    func cardDetail(id: String) async throws -> CardDetail {
        try requireReachable()
        return try await backing.cardDetail(id: id)
    }

    func setMarketingOptIn(cardID: String, isOptedIn: Bool) async throws -> LoyaltyCard {
        try requireReachable()
        return try await backing.setMarketingOptIn(cardID: cardID, isOptedIn: isOptedIn)
    }

    func leave(cardID: String) async throws {
        try requireReachable()
        try await backing.leave(cardID: cardID)
    }

    func pass(cardID: String) async throws -> Data {
        try requireReachable()
        return try await backing.pass(cardID: cardID)
    }

    func messages(since date: Date?) async throws -> [LoopMessage] {
        try requireReachable()
        let all = try await backing.messages(since: nil) + extraMessages
        let sorted = all.sorted { $0.sentAt > $1.sentAt }
        guard let date else { return sorted }
        return sorted.filter { $0.sentAt > date }
    }

    func savings() async throws -> Savings {
        try requireReachable()
        return try await backing.savings()
    }

    func submitTap(url: URL) async throws -> TapResult {
        try requireReachable()
        return try await backing.submitTap(url: url)
    }

    func completeTap(session: String, action: TapResult.Completion) async throws -> TapResult {
        try requireReachable()
        return try await backing.completeTap(session: session, action: action)
    }

    func updatePushToken(_ pushToken: String?) async throws {
        try requireReachable()
    }
}
