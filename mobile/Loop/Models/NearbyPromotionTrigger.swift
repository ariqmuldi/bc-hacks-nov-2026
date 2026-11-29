import Foundation

/// The server's answer to `POST /nearby-promotions/{id}/trigger`, as defined in docs/api.md.
///
/// Either `message` is the alert to show, or it is `nil` and `reason` says why nothing should be.
struct NearbyPromotionTrigger: Codable, Sendable, Hashable {
    /// The message to post as a local notification. It's also recorded in the inbox.
    let message: LoopMessage?
    /// Why nothing should be shown, such as `"frequency_cap"` or `"outside_hours"`. Kept as text,
    /// because any reason, known or not, means the same thing: show nothing.
    let reason: String?
}
