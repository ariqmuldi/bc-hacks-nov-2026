import Foundation

/// Picks which businesses to watch for nearby alerts.
///
/// Only businesses the user has a card for qualify: a reward is waiting, they're one or two stamps
/// from a reward, or there's a live offer they've agreed to hear about.
enum NearbyAlertPlanner {
    /// iOS monitors at most 20 regions per app.
    static let maximumRegions = 20
    static let closeToRewardThreshold = 2

    static func candidates(
        cards: [LoyaltyCard],
        mutedCategories: Set<BusinessCategory>,
        from origin: Coordinate?,
        limit: Int = maximumRegions
    ) -> [NearbyAlertCandidate] {
        let candidates = cards.compactMap { card -> NearbyAlertCandidate? in
            guard let reason = reason(for: card, mutedCategories: mutedCategories) else { return nil }
            return NearbyAlertCandidate(
                businessID: card.businessID,
                cardID: card.id,
                businessName: card.business.name,
                latitude: card.business.latitude,
                longitude: card.business.longitude,
                reason: reason)
        }
        let sorted = candidates.sorted { first, second in
            if first.reason.priority != second.reason.priority {
                return first.reason.priority < second.reason.priority
            }
            if let origin {
                return origin.distance(to: first.coordinate) < origin.distance(to: second.coordinate)
            }
            return first.businessName.localizedCaseInsensitiveCompare(second.businessName) == .orderedAscending
        }
        return Array(sorted.prefix(max(limit, 0)))
    }

    private static func reason(
        for card: LoyaltyCard, mutedCategories: Set<BusinessCategory>
    ) -> NearbyAlertCandidate.Reason? {
        let rewardTitle = card.business.program.rewardTitle
        if let reward = card.rewards.first {
            return .rewardWaiting(rewardTitle: reward.title)
        }
        if card.hasRewardReady {
            return .rewardWaiting(rewardTitle: rewardTitle)
        }
        if (1...closeToRewardThreshold).contains(card.stampsRemaining) {
            return .closeToReward(stampsLeft: card.stampsRemaining, rewardTitle: rewardTitle)
        }
        // Offers are promotions, so they respect the per-card opt-out and muted categories.
        if let offer = card.activeOffer, card.marketingOptIn, !mutedCategories.contains(card.business.category) {
            return .offer(title: offer.title, description: offer.description)
        }
        return nil
    }
}
