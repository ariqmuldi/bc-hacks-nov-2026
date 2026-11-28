/// One horizontal shelf on the Discover feed.
struct FeedSection: Identifiable, Equatable, Sendable {
    enum Kind: String, Sendable {
        case closeToReward
        case offers
        case favorites
        case nearby
        case newOnLoop
        case popular
    }

    enum Content: Equatable, Sendable {
        case cards([LoyaltyCard])
        case businesses([BusinessSummary])
    }

    let kind: Kind
    let title: String
    let subtitle: String
    let content: Content

    var id: Kind { kind }
}
