import Foundation

/// One entry in a card's history.
struct ActivityItem: Codable, Sendable, Hashable, Identifiable {
    enum Kind: String, Codable, Sendable, Hashable {
        case join
        case stamp
        case rewardEarned = "reward_earned"
        case redeem
        case adjust
        case offer
        /// A bonus from inviting a friend, on either the friend's card or the inviter's.
        case referral
        case other

        /// Activity types added by a newer server decode as `.other` instead of failing.
        init(from decoder: any Decoder) throws {
            let rawValue = try decoder.singleValueContainer().decode(String.self)
            self = Kind(rawValue: rawValue) ?? .other
        }

        /// SF Symbol that represents the kind of activity.
        var symbolName: String {
            switch self {
            case .join: "person.crop.circle.badge.checkmark"
            case .stamp: "checkmark.seal.fill"
            case .rewardEarned: "gift.fill"
            case .redeem: "party.popper.fill"
            case .adjust: "slider.horizontal.3"
            case .offer: "tag.fill"
            case .referral: "person.2.fill"
            case .other: "clock.fill"
            }
        }
    }

    let id: String
    let type: Kind
    let title: String
    let detail: String?
    let stampsDelta: Int
    let occurredAt: Date
}
