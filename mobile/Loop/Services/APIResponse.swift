/// The JSON envelopes the API wraps its payloads in. See docs/api.md.
enum APIResponse {
    struct Businesses: Codable, Sendable {
        let businesses: [BusinessSummary]
    }

    struct Business: Codable, Sendable {
        let business: BusinessDetail
    }

    struct Card: Codable, Sendable {
        let card: LoyaltyCard
    }

    struct Cards: Codable, Sendable {
        let cards: [LoyaltyCard]
    }

    struct Messages: Codable, Sendable {
        let messages: [LoopMessage]
    }

    struct SavingsSummary: Codable, Sendable {
        let savings: Savings
    }

    struct Tap: Codable, Sendable {
        let result: TapResult
    }

    struct DeviceRegistration: Codable, Sendable {
        let deviceToken: String
        let consumerID: String

        private enum CodingKeys: String, CodingKey {
            case deviceToken
            case consumerID = "consumerId"
        }
    }
}
