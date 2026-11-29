import Foundation

/// A time-limited bonus a business is running.
struct Offer: Codable, Sendable, Hashable, Identifiable {
    enum Kind: String, Codable, Sendable, Hashable {
        case doubleStamps = "double_stamps"
        case bonusStamps = "bonus_stamps"
        case freeItem = "free_item"
        case percentOff = "percent_off"
        case bogo
        case other

        /// Offer kinds added by a newer server decode as `.other` instead of failing.
        init(from decoder: any Decoder) throws {
            let rawValue = try decoder.singleValueContainer().decode(String.self)
            self = Kind(rawValue: rawValue) ?? .other
        }

        /// SF Symbol that represents the kind of offer.
        var symbolName: String {
            switch self {
            case .doubleStamps: "square.stack.fill"
            case .bonusStamps: "plus.circle.fill"
            case .freeItem: "gift.fill"
            case .percentOff: "percent"
            case .bogo: "person.2.fill"
            case .other: "tag.fill"
            }
        }
    }

    let id: String
    let kind: Kind
    let title: String
    let description: String
    let endsAt: Date?
}
