import Foundation

/// The Loop mobile API, as defined in docs/api.md. Views never call this directly; `LoopStore` does.
protocol LoopAPI: Sendable {
    func health() async throws -> HealthStatus

    func businesses(
        near coordinate: Coordinate?, category: BusinessCategory?, query: String?
    ) async throws -> [BusinessSummary]
    func business(id: String, near coordinate: Coordinate?) async throws -> BusinessDetail
    /// Creates the caller's card at a business. Joining twice returns the existing card.
    func join(businessID: String, marketingOptIn: Bool) async throws -> LoyaltyCard

    func cards() async throws -> [LoyaltyCard]
    func cardDetail(id: String) async throws -> CardDetail
    func setMarketingOptIn(cardID: String, isOptedIn: Bool) async throws -> LoyaltyCard
    func leave(cardID: String) async throws
    /// The signed Apple Wallet pass for a card. Throws `.walletPassesUnavailable` without server signing.
    func pass(cardID: String) async throws -> Data

    func messages(since date: Date?) async throws -> [LoopMessage]
    func savings() async throws -> Savings
    func submitTap(url: URL) async throws -> TapResult
    /// Finishes a tap that answered `.rewardAvailable`: use the reward, or keep it and stamp.
    func completeTap(session: String, action: TapResult.Completion) async throws -> TapResult
    func updatePushToken(_ pushToken: String?) async throws
    /// Says the user walked into one of a nearby promotion's spots. Sends only the promotion's id,
    /// never a location. The answer is the message to show, or the reason to show nothing.
    func triggerNearbyPromotion(id: String) async throws -> NearbyPromotionTrigger
}
