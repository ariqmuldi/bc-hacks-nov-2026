/// What happened when the app submitted a tap link, as defined by `TapResult` in docs/api.md.
struct TapResult: Codable, Sendable, Hashable {
    enum Outcome: String, Codable, Sendable, Hashable {
        case joined
        case stamped
        /// A reward is waiting and nothing has changed yet; finish with `TapResult.Completion`.
        case rewardAvailable = "reward_available"
        case redeemed
        case cooldown
        case invalid
        case blocked

        /// Outcomes added by a newer server decode as `.invalid` instead of failing.
        init(from decoder: any Decoder) throws {
            let rawValue = try decoder.singleValueContainer().decode(String.self)
            self = Outcome(rawValue: rawValue) ?? .invalid
        }
    }

    let outcome: Outcome
    let message: String
    let card: LoyaltyCard?
    let stampsEarned: Int
    let rewardEarned: Bool
    /// Seconds until a stamp can be collected again. Only set for `.cooldown`.
    let retryAfterSeconds: Double?
    /// Passed back to finish the tap. Only set for `.rewardAvailable`.
    var tapSession: String?
    /// Whether this tap switched the card to the VIP design. Read `becameVip` instead.
    var becameVipStatus: Bool? = nil

    /// True only on the tap that turned the card into the business's VIP card.
    var becameVip: Bool { becameVipStatus ?? false }

    private enum CodingKeys: String, CodingKey {
        case outcome
        case message
        case card
        case stampsEarned
        case rewardEarned
        case retryAfterSeconds
        case tapSession
        case becameVipStatus = "becameVip"
    }

    /// What the customer chose when a tap found a reward waiting.
    enum Completion: String, Codable, Sendable, Hashable {
        /// Use the reward now.
        case redeem
        /// Keep the reward and collect a stamp for this visit.
        case stamp
    }
}
