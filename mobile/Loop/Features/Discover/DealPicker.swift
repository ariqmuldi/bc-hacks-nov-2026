import Foundation

/// One card in the Discover carousel: a business and why it's worth going today.
struct DealPick: Identifiable, Equatable, Sendable {
    let business: BusinessSummary
    /// A short label for the card's corner, for example "Today only" or "2 visits away".
    let tag: String
    /// One sentence about the deal, using the user's own progress when they have a card.
    let line: String

    var id: String { business.id }
}

/// Chooses the deals for the top of Discover. Built on the device from businesses and cards.
enum DealPicker {
    static let limit = 6

    /// Offers at places the user already collects at come first, then cards close to a reward,
    /// then offers at places they haven't joined. Nearest first within each group.
    static func picks(
        businesses: [BusinessSummary], cards: [LoyaltyCard], now: Date, calendar: Calendar = .current
    ) -> [DealPick] {
        let cardsByBusiness = Dictionary(cards.map { ($0.businessID, $0) }) { first, _ in first }
        let businessesByID = Dictionary(businesses.map { ($0.id, $0) }) { first, _ in first }
        let nearestFirst = FeedComposer.sortedByDistance(businesses)
        var picks: [DealPick] = []

        func add(_ pick: DealPick) {
            guard !picks.contains(where: { $0.id == pick.id }) else { return }
            picks.append(pick)
        }

        for business in nearestFirst {
            guard let offer = business.activeOffer, let card = cardsByBusiness[business.id] else { continue }
            add(
                DealPick(
                    business: business, tag: endsText(offer.endsAt, now: now, calendar: calendar),
                    line: offerLine(offer, card: card)))
        }

        let closeCards = CardSorter.closestToRewardFirst(cards).filter {
            !$0.hasRewardReady && $0.stampsRemaining <= FeedComposer.closeToRewardThreshold
        }
        for card in closeCards {
            let business = businessesByID[card.businessID] ?? card.business
            let visits = card.stampsRemaining == 1 ? "1 visit away" : "\(card.stampsRemaining) visits away"
            add(DealPick(business: business, tag: visits, line: closeLine(card)))
        }

        for business in nearestFirst {
            guard let offer = business.activeOffer else { continue }
            add(
                DealPick(
                    business: business, tag: endsText(offer.endsAt, now: now, calendar: calendar),
                    line: offer.description))
        }

        return Array(picks.prefix(limit))
    }

    /// "Today only", "Ends Friday", "Ends Dec 12", or "On now" when the offer doesn't end.
    static func endsText(_ endsAt: Date?, now: Date, calendar: Calendar) -> String {
        guard let endsAt else { return "On now" }
        if calendar.isDate(endsAt, inSameDayAs: now) {
            return "Today only"
        }
        var style = Date.FormatStyle.dateTime
        style.calendar = calendar
        style.timeZone = calendar.timeZone
        style.locale = calendar.locale ?? .current
        if endsAt.timeIntervalSince(now) < 6 * 86_400 {
            return "Ends \(endsAt.formatted(style.weekday(.wide)))"
        }
        return "Ends \(endsAt.formatted(style.month(.abbreviated).day()))"
    }

    private static func offerLine(_ offer: Offer, card: LoyaltyCard) -> String {
        let progress = "You're at \(card.stamps) of \(card.stampsRequired)."
        switch offer.kind {
        case .doubleStamps:
            return "Double stamps. \(progress)"
        default:
            return "\(offer.title). \(progress)"
        }
    }

    private static func closeLine(_ card: LoyaltyCard) -> String {
        let reward = card.business.program.rewardTitle
        let lowered = reward.prefix(1).lowercased() + reward.dropFirst()
        let more = card.stampsRemaining == 1 ? "1 more" : "\(card.stampsRemaining) more"
        return "\(more) and your \(lowered) is on them."
    }
}
