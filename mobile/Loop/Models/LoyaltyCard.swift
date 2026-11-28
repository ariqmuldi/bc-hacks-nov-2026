import Foundation

/// The caller's loyalty card at one business, as defined by `Card` in docs/api.md.
struct LoyaltyCard: Codable, Sendable, Hashable, Identifiable {
    struct LatestMessage: Codable, Sendable, Hashable {
        let body: String
        let sentAt: Date
    }

    let id: String
    let businessID: String
    var business: BusinessSummary
    var stamps: Int
    let stampsRequired: Int
    var rewardsAvailable: Int
    /// Rewards that are earned and not used yet.
    var rewards: [Reward]
    let lifetimeVisits: Int
    let totalSavedCents: Int
    let joinedAt: Date
    let lastVisitAt: Date?
    var marketingOptIn: Bool
    /// What staff scan or type at the counter.
    let scanCode: String
    let latestMessage: LatestMessage?
    /// An offer attached to this card, or else the business-wide one.
    let activeOffer: Offer?
    /// Whether the server can produce a signed Apple Wallet pass for this card.
    let walletPassAvailable: Bool
    let webCardURLString: String

    var webCardURL: URL? { URL(string: webCardURLString) }

    var hasRewardReady: Bool { rewardsAvailable > 0 }

    /// Stamps still needed to fill the card. Never negative.
    var stampsRemaining: Int { max(stampsRequired - stamps, 0) }

    /// Progress toward the next reward, from 0 to 1.
    var progress: Double {
        guard stampsRequired > 0 else { return 0 }
        return min(Double(stamps) / Double(stampsRequired), 1)
    }

    private enum CodingKeys: String, CodingKey {
        case id
        case businessID = "businessId"
        case business
        case stamps
        case stampsRequired
        case rewardsAvailable
        case rewards
        case lifetimeVisits
        case totalSavedCents
        case joinedAt
        case lastVisitAt
        case marketingOptIn
        case scanCode
        case latestMessage
        case activeOffer
        case walletPassAvailable
        case webCardURLString = "webCardUrl"
    }
}
