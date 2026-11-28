/// The response of `GET /cards/{id}`: the card plus its recent history.
struct CardDetail: Codable, Sendable, Hashable {
    var card: LoyaltyCard
    /// Newest first, at most 50.
    let activity: [ActivityItem]
    /// Newest first, at most 50.
    let messages: [LoopMessage]
}
