import Foundation

/// Estimates what the user could save by joining programs they aren't part of yet.
///
/// This is a projection, not a record: it assumes they'd visit a new place about as often as
/// they visit the places they already collect stamps at.
enum SavingsEstimator {
    struct Suggestion: Identifiable, Equatable, Sendable {
        let business: BusinessSummary
        /// The value of rewards this program would return in a typical month.
        let monthlyCents: Int

        var id: String { business.id }
    }

    struct Estimate: Equatable, Sendable {
        /// The visit rate the estimate assumes for each suggested place.
        let visitsPerMonth: Double
        let suggestions: [Suggestion]

        var totalMonthlyCents: Int {
            suggestions.reduce(0) { $0 + $1.monthlyCents }
        }
    }

    /// About once a week, used when the user has no visit history to learn from.
    static let defaultVisitsPerMonth = 4.0
    static let suggestionLimit = 3

    /// How often the user visits a typical place, averaged over cards they've had for two weeks or more.
    static func visitsPerMonth(from cards: [LoyaltyCard], now: Date) -> Double {
        let rates = cards.compactMap { card -> Double? in
            let daysAsMember = now.timeIntervalSince(card.joinedAt) / 86_400
            guard daysAsMember >= 14, card.lifetimeVisits > 0 else { return nil }
            return Double(card.lifetimeVisits) / daysAsMember * 30
        }
        guard !rates.isEmpty else { return defaultVisitsPerMonth }
        let average = rates.reduce(0, +) / Double(rates.count)
        return min(max(average, 2), 12)
    }

    /// The value of rewards a program returns each month at a given visit rate.
    static func monthlyCents(for program: LoyaltyProgram, visitsPerMonth: Double) -> Int {
        guard program.stampsRequired > 0 else { return 0 }
        let rewardsPerMonth = visitsPerMonth / Double(program.stampsRequired)
        return Int((rewardsPerMonth * Double(program.rewardValueCents)).rounded())
    }

    /// The nearest programs the user hasn't joined, with what each could save them.
    static func estimate(businesses: [BusinessSummary], cards: [LoyaltyCard], now: Date) -> Estimate {
        let rate = visitsPerMonth(from: cards, now: now)
        let joinedIDs = Set(cards.map(\.businessID))
        let unjoined = businesses.filter { !joinedIDs.contains($0.id) && !$0.isMember }
        let suggestions = FeedComposer.sortedByDistance(unjoined)
            .prefix(suggestionLimit)
            .map { Suggestion(business: $0, monthlyCents: monthlyCents(for: $0.program, visitsPerMonth: rate)) }
            .filter { $0.monthlyCents > 0 }
        return Estimate(visitsPerMonth: rate, suggestions: Array(suggestions))
    }
}
