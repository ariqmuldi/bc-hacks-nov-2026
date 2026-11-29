import Foundation

/// Orders loyalty cards the way the Cards tab shows them.
enum CardSorter {
    /// Cards with a reward waiting come first, then the cards with the fewest stamps left.
    static func closestToRewardFirst(_ cards: [LoyaltyCard]) -> [LoyaltyCard] {
        cards.sorted { first, second in
            if first.hasRewardReady != second.hasRewardReady {
                return first.hasRewardReady
            }
            if first.stampsRemaining != second.stampsRemaining {
                return first.stampsRemaining < second.stampsRemaining
            }
            return first.business.name.localizedCaseInsensitiveCompare(second.business.name) == .orderedAscending
        }
    }
}
