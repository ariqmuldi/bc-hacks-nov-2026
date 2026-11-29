import Foundation

/// Picks which circles to watch for nearby alerts, and how to change the circles already watched.
///
/// Only businesses the user has a card for qualify. A business gets a circle around the shop when
/// a reward is waiting, they're one or two stamps from a reward, or there's a live offer they've
/// agreed to hear about. A nearby promotion gets one circle per spot the business picked, as long
/// as the user accepts promotions from that business.
enum NearbyAlertPlanner {
    /// iOS monitors at most 20 regions per app.
    static let maximumRegions = 20
    static let closeToRewardThreshold = 2

    /// What to change in the region monitor to go from the circles it watches to the wanted ones.
    struct RegionChanges: Equatable, Sendable {
        /// Identifiers to stop watching, sorted.
        var removals: [String]
        /// Circles to start watching, in the order they were wanted.
        var additions: [NearbyAlertCandidate]
    }

    static func candidates(
        cards: [LoyaltyCard],
        mutedCategories: Set<BusinessCategory>,
        notifiesAboutOffers: Bool,
        from origin: Coordinate?,
        limit: Int = maximumRegions
    ) -> [NearbyAlertCandidate] {
        var seen = Set<String>()
        let candidates = cards.flatMap { card in
            var candidates: [NearbyAlertCandidate] = []
            if let reason = reason(for: card, mutedCategories: mutedCategories) {
                candidates.append(
                    NearbyAlertCandidate(
                        regionID: card.businessID,
                        businessID: card.businessID,
                        cardID: card.id,
                        businessName: card.business.name,
                        latitude: card.business.latitude,
                        longitude: card.business.longitude,
                        radiusMeters: NearbyAlertCandidate.businessRadiusMeters,
                        reason: reason))
            }
            candidates += promotionCandidates(
                for: card, mutedCategories: mutedCategories, notifiesAboutOffers: notifiesAboutOffers)
            return candidates
        }
        .filter { seen.insert($0.regionID).inserted }

        let sorted = candidates.sorted { first, second in
            if first.reason.priority != second.reason.priority {
                return first.reason.priority < second.reason.priority
            }
            if let origin {
                let firstDistance = distance(from: origin, to: first)
                let secondDistance = distance(from: origin, to: second)
                if firstDistance != secondDistance {
                    return firstDistance < secondDistance
                }
            }
            let byName = first.businessName.localizedCaseInsensitiveCompare(second.businessName)
            if byName != .orderedSame {
                return byName == .orderedAscending
            }
            return first.regionID < second.regionID
        }
        return Array(sorted.prefix(max(limit, 0)))
    }

    /// The changes that turn the watched regions into the wanted ones.
    ///
    /// A region stays as it is only when it's watched and its circle is unchanged. One whose centre
    /// or radius moved is removed and added again, because iOS can't edit a condition in place. A
    /// watched region with no saved description is treated as changed, since its circle is unknown.
    static func regionChanges(
        stored: [NearbyAlertCandidate],
        monitored: Set<String>,
        wanted: [NearbyAlertCandidate]
    ) -> RegionChanges {
        let storedByID = Dictionary(stored.map { ($0.regionID, $0) }) { first, _ in first }
        var seen = Set<String>()
        let uniqueWanted = wanted.filter { seen.insert($0.regionID).inserted }
        let wantedByID = Dictionary(uniqueWanted.map { ($0.regionID, $0) }) { first, _ in first }

        let stale = monitored.filter { identifier in
            guard let wanted = wantedByID[identifier] else { return true }
            guard let saved = storedByID[identifier] else { return true }
            return !saved.hasSameRegion(as: wanted)
        }
        let additions = uniqueWanted.filter { !monitored.contains($0.regionID) || stale.contains($0.regionID) }
        return RegionChanges(removals: stale.sorted(), additions: additions)
    }

    // MARK: - Helpers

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

    /// One candidate per watchable spot of the card's nearby promotions. Promotions respect the
    /// per-card opt-out, muted categories and the switch for offer notifications.
    private static func promotionCandidates(
        for card: LoyaltyCard, mutedCategories: Set<BusinessCategory>, notifiesAboutOffers: Bool
    ) -> [NearbyAlertCandidate] {
        guard card.marketingOptIn, notifiesAboutOffers, !mutedCategories.contains(card.business.category) else {
            return []
        }
        return card.nearbyPromotions.flatMap { promotion -> [NearbyAlertCandidate] in
            if let hours = promotion.activeHours, !hours.isEverActive { return [] }
            return promotion.spots.filter(\.isWatchable).map { spot in
                NearbyAlertCandidate(
                    regionID: NearbyAlertCandidate.promotionRegionID(promotionID: promotion.id, spotID: spot.id),
                    businessID: card.businessID,
                    cardID: card.id,
                    businessName: card.business.name,
                    latitude: spot.latitude,
                    longitude: spot.longitude,
                    radiusMeters: spot.radiusMeters,
                    reason: .promotion(promotionID: promotion.id, activeHours: promotion.activeHours))
            }
        }
    }

    /// How far the user is from the edge of a circle, or zero when already inside it.
    private static func distance(from origin: Coordinate, to candidate: NearbyAlertCandidate) -> Double {
        max(origin.distance(to: candidate.coordinate) - candidate.radiusMeters, 0)
    }
}
