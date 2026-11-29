/// The caller's progress at a business, embedded in `BusinessSummary`.
struct MembershipSummary: Codable, Sendable, Hashable {
    let cardID: String
    var stamps: Int
    let stampsRequired: Int
    var rewardsAvailable: Int

    private enum CodingKeys: String, CodingKey {
        case cardID = "cardId"
        case stamps
        case stampsRequired
        case rewardsAvailable
    }
}
