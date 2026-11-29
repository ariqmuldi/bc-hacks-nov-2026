/// The icon a business uses for its stamps, as defined by `StampIcon` in docs/api.md.
enum StampIcon: String, Codable, Sendable, Hashable, CaseIterable {
    case cup
    case star
    case heart
    case leaf
    case scissors
    case paw
    case bolt
    case donut
    case bowl
    case dumbbell

    /// Icons added by a newer server decode as `.star` instead of failing.
    init(from decoder: any Decoder) throws {
        let rawValue = try decoder.singleValueContainer().decode(String.self)
        self = StampIcon(rawValue: rawValue) ?? .star
    }

    /// SF Symbol used to draw the stamp.
    var symbolName: String {
        switch self {
        case .cup: "cup.and.saucer.fill"
        case .star: "star.fill"
        case .heart: "heart.fill"
        case .leaf: "leaf.fill"
        case .scissors: "scissors"
        case .paw: "pawprint.fill"
        case .bolt: "bolt.fill"
        case .donut: "circle.circle.fill"
        case .bowl: "fork.knife"
        case .dumbbell: "dumbbell.fill"
        }
    }
}
