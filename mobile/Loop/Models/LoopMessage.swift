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

    private enum CodingKeys: String, CodingKey {
        case id
        case cardID = "cardId"
        case businessID = "businessId"
        case businessName
        case kind
        case body
        case sentAt
        case offer
    }
}
