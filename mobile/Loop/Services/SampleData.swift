import Foundation

/// Ready-made values from the bundled fixtures, for previews and tests.
enum SampleData {
    /// Empty if the fixtures can't be read, which only happens if they're missing from the bundle.
    static let fixtures: SampleFixtures =
        (try? SampleFixtures.load()) ?? SampleFixtures(businesses: [], cardDetails: [], savings: .empty)

    static var businessDetails: [BusinessDetail] {
        fixtures.businesses.map { detail in
            var detail = detail
            detail.summary = summary(for: detail)
            return detail
        }
    }

    static var businesses: [BusinessSummary] {
        businessDetails.map(\.summary)
    }

    static var cardDetails: [CardDetail] {
        fixtures.cardDetails
    }

    static var cards: [LoyaltyCard] {
        CardSorter.closestToRewardFirst(fixtures.cardDetails.map(\.card))
    }

    static var messages: [LoopMessage] {
        fixtures.cardDetails.flatMap(\.messages).sorted { $0.sentAt > $1.sentAt }
    }

    static var savings: Savings {
        fixtures.savings
    }

    /// The fixture summary with the opening status the server would have computed.
    private static func summary(for detail: BusinessDetail) -> BusinessSummary {
        var summary = detail.summary
        let status = OpeningHours(days: detail.hours).status(at: .now, calendar: .current, locale: .current)
        summary.isOpenNow = status?.isOpen
        summary.todayHours = status?.todayText
        return summary
    }
}
