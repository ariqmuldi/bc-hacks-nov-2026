import Foundation

/// Decides which newly arrived messages become notifications, based on the user's settings.
enum MessageNotificationPlanner {
    struct Settings: Equatable, Sendable {
        /// Stamp and reward updates.
        var notifiesAboutUpdates = true
        /// Offers and promotions.
        var notifiesAboutOffers = true
        /// Business categories whose promotions are silenced.
        var mutedCategories: Set<BusinessCategory> = []
    }

    /// A burst of messages (for example after a long time offline) only notifies about the newest few.
    static let maximumPerBatch = 3

    static func notifications(
        for messages: [LoopMessage],
        settings: Settings,
        categoryByBusinessID: [String: BusinessCategory]
    ) -> [LocalNotification] {
        messages
            .filter { message in
                // The app already showed it, as a nearby alert, when the user walked past.
                guard !message.shownAsNearbyAlert else { return false }
                switch message.kind {
                case .transactional:
                    return settings.notifiesAboutUpdates
                case .marketing:
                    guard settings.notifiesAboutOffers else { return false }
                    guard let category = categoryByBusinessID[message.businessID] else { return true }
                    return !settings.mutedCategories.contains(category)
                }
            }
            .sorted { $0.sentAt > $1.sentAt }
            .prefix(maximumPerBatch)
            .map(notification(for:))
    }

    /// The notification for one message. Nearby promotion alerts use it too, so the same message
    /// posted twice replaces the first notification instead of stacking.
    static func notification(for message: LoopMessage) -> LocalNotification {
        LocalNotification(
            id: "message-\(message.id)",
            title: message.businessName,
            body: message.body,
            link: .card(id: message.cardID),
            threadID: message.businessID)
    }
}
