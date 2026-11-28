import Foundation

/// A notification the app posts itself, without a push from the server.
struct LocalNotification: Equatable, Sendable, Identifiable {
    /// Posting the same identifier twice replaces the earlier notification.
    let id: String
    let title: String
    let body: String
    /// Where tapping the notification leads.
    let link: DeepLink?
    /// Groups notifications from the same business together.
    let threadID: String
}
