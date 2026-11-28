import Foundation

/// A reward the customer has earned and not used yet.
struct Reward: Codable, Sendable, Hashable, Identifiable {
    let id: String
    let title: String
    let valueCents: Int
    let earnedAt: Date
    let expiresAt: Date?
}
