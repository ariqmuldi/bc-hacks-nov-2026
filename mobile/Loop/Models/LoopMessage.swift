import Foundation

/// A message a business sent to one of the caller's cards, as defined by `Message` in docs/api.md.
struct LoopMessage: Codable, Sendable, Hashable, Identifiable {
    enum Kind: String, Codable, Sendable, Hashable {
        /// Stamp and reward updates.
        case transactional
        /// Offers and promotions.
        case marketing

        /// Kinds added by a newer server decode as `.transactional` instead of failing.
        init(from decoder: any Decoder) throws {
            let rawValue = try decoder.singleValueContainer().decode(String.self)
            self = Kind(rawValue: rawValue) ?? .transactional
        }
    }

    let id: String
    let cardID: String
    let businessID: String
    let businessName: String
    let kind: Kind
    let body: String
    let sentAt: Date
    /// The offer the message carried, if any.
    let offer: Offer?
    /// `true` when the app already showed this message itself as a nearby alert, so it mustn't notify again.
    var shownAsNearbyAlert = false

    private enum CodingKeys: String, CodingKey {
        case id
        case cardID = "cardId"
        case businessID = "businessId"
        case businessName
        case kind
        case body
        case sentAt
        case offer
        case shownAsNearbyAlert
    }
}

// MARK: - Decoding

// In an extension so the memberwise initializer stays available.
extension LoopMessage {
    /// Data saved by an older version of the app has no `shownAsNearbyAlert`, so a missing key means `false`.
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        cardID = try container.decode(String.self, forKey: .cardID)
        businessID = try container.decode(String.self, forKey: .businessID)
        businessName = try container.decode(String.self, forKey: .businessName)
        kind = try container.decode(Kind.self, forKey: .kind)
        body = try container.decode(String.self, forKey: .body)
        sentAt = try container.decode(Date.self, forKey: .sentAt)
        offer = try container.decodeIfPresent(Offer.self, forKey: .offer)
        shownAsNearbyAlert = try container.decodeIfPresent(Bool.self, forKey: .shownAsNearbyAlert) ?? false
    }
}
