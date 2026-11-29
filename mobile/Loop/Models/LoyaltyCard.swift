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
    /// Promotions this card should watch for on the device. Empty when the card has opted out.
    var nearbyPromotions: [NearbyPromotion] = []
    /// This card's invite link. `nil` when the business has referrals off, the card was removed or
    /// blocked, or the server is older than referrals.
    var referral: CardReferral? = nil

    var webCardURL: URL? { URL(string: webCardURLString) }

    /// The referral, when it has a link that can be shared.
    var shareableReferral: CardReferral? {
        guard let referral, referral.url != nil else { return nil }
        return referral
    }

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
        case nearbyPromotions
        case referral
    }
}

// MARK: - Decoding

// In an extension so the memberwise initializer stays available.
extension LoyaltyCard {
    /// Data saved by an older version of the app has no `nearbyPromotions` or `referral`, so a missing
    /// key means none.
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        businessID = try container.decode(String.self, forKey: .businessID)
        business = try container.decode(BusinessSummary.self, forKey: .business)
        stamps = try container.decode(Int.self, forKey: .stamps)
        stampsRequired = try container.decode(Int.self, forKey: .stampsRequired)
        rewardsAvailable = try container.decode(Int.self, forKey: .rewardsAvailable)
        rewards = try container.decode([Reward].self, forKey: .rewards)
        lifetimeVisits = try container.decode(Int.self, forKey: .lifetimeVisits)
        totalSavedCents = try container.decode(Int.self, forKey: .totalSavedCents)
        joinedAt = try container.decode(Date.self, forKey: .joinedAt)
        lastVisitAt = try container.decodeIfPresent(Date.self, forKey: .lastVisitAt)
        marketingOptIn = try container.decode(Bool.self, forKey: .marketingOptIn)
        scanCode = try container.decode(String.self, forKey: .scanCode)
        latestMessage = try container.decodeIfPresent(LatestMessage.self, forKey: .latestMessage)
        activeOffer = try container.decodeIfPresent(Offer.self, forKey: .activeOffer)
        walletPassAvailable = try container.decode(Bool.self, forKey: .walletPassAvailable)
        webCardURLString = try container.decode(String.self, forKey: .webCardURLString)
        nearbyPromotions = try container.decodeIfPresent([NearbyPromotion].self, forKey: .nearbyPromotions) ?? []
        referral = try container.decodeIfPresent(CardReferral.self, forKey: .referral)
    }
}
