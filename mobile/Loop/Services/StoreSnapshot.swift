import Foundation

/// The last data the app got from a live server, saved so cards still open without a connection.
struct StoreSnapshot: Codable, Sendable, Equatable {
    /// The server the data came from. A snapshot is only used for the same server.
    let serverURL: String
    let savedAt: Date
    let businesses: [BusinessSummary]
    let cards: [LoyaltyCard]
    let messages: [LoopMessage]
    let savings: Savings?
}
