import Foundation

/// An in-memory stand-in for the server, backed by the bundled fixtures.
///
/// Used by previews and tests, and as the fallback when no Loop server has ever been reached.
/// Changes (joining, leaving, opting out) last until the app restarts.
actor SampleLoopAPI: LoopAPI {
    private var businesses: [BusinessDetail]
    private var cardDetails: [CardDetail]
    private let fixtureSavings: Savings
    private let calendar: Calendar
    private let locale: Locale
    private let now: @Sendable () -> Date

    init(
        fixtures: SampleFixtures,
        calendar: Calendar = .current,
        locale: Locale = .current,
        now: @escaping @Sendable () -> Date = { .now }
    ) {
        self.businesses = fixtures.businesses
        self.cardDetails = fixtures.cardDetails
        self.fixtureSavings = fixtures.savings
        self.calendar = calendar
        self.locale = locale
        self.now = now
    }

    // MARK: - LoopAPI

    func health() async throws -> HealthStatus {
        HealthStatus(ok: true, name: "loop-sample", version: "sample", walletPassesEnabled: false)
    }

    func businesses(
        near coordinate: Coordinate?, category: BusinessCategory?, query: String?
    ) async throws -> [BusinessSummary] {
        let needle = query?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() ?? ""
        let matches = businesses.map { summary(for: $0, near: coordinate) }.filter { business in
            if let category, business.category != category { return false }
            guard !needle.isEmpty else { return true }
            let haystack = [business.name, business.tagline, business.category.displayName].joined(separator: " ")
            return haystack.lowercased().contains(needle)
        }
        return matches.sorted { first, second in
            if let firstDistance = first.distanceMeters, let secondDistance = second.distanceMeters {
                return firstDistance < secondDistance
            }
            return first.name.localizedCaseInsensitiveCompare(second.name) == .orderedAscending
        }
    }

    func business(id: String, near coordinate: Coordinate?) async throws -> BusinessDetail {
        guard var detail = businesses.first(where: { $0.id == id }) else {
            throw APIError.notFound("That business doesn't exist.")
        }
        detail.summary = summary(for: detail, near: coordinate)
        return detail
    }

    func join(businessID: String, marketingOptIn: Bool) async throws -> LoyaltyCard {
        if let existing = cardDetails.first(where: { $0.card.businessID == businessID }) {
            return refreshed(existing.card)
        }
        guard let detail = businesses.first(where: { $0.id == businessID }) else {
            throw APIError.notFound("That business doesn't exist.")
        }

        let joinedAt = now()
        let program = detail.summary.program
        let cardID = "crd_sample_\(detail.summary.slug)"
        let welcome =
            "Welcome to \(detail.summary.name)! 1/\(program.stampsRequired). "
            + "\(max(program.stampsRequired - 1, 0)) more for a \(program.rewardTitle.lowercased())."

        var business = detail.summary
        business.membership = MembershipSummary(
            cardID: cardID, stamps: 1, stampsRequired: program.stampsRequired, rewardsAvailable: 0)

        let card = LoyaltyCard(
            id: cardID,
            businessID: businessID,
            business: business,
            stamps: 1,
            stampsRequired: program.stampsRequired,
            rewardsAvailable: 0,
            rewards: [],
            lifetimeVisits: 0,
            totalSavedCents: 0,
            joinedAt: joinedAt,
            lastVisitAt: nil,
            marketingOptIn: marketingOptIn,
            scanCode: Self.makeScanCode(),
            latestMessage: LoyaltyCard.LatestMessage(body: welcome, sentAt: joinedAt),
            activeOffer: detail.summary.activeOffer,
            walletPassAvailable: false,
            webCardURLString: "",
            // A sample card has no invite link: one would lead nowhere.
            referral: nil)
        let activity = ActivityItem(
            id: "evt_sample_\(detail.summary.slug)_join",
            type: .join,
            title: "Joined \(program.name)",
            detail: "Welcome stamp added",
            stampsDelta: 1,
            occurredAt: joinedAt)
        let message = LoopMessage(
            id: "msg_sample_\(detail.summary.slug)_welcome",
            cardID: cardID,
            businessID: businessID,
            businessName: detail.summary.name,
            kind: .transactional,
            body: welcome,
            sentAt: joinedAt,
            offer: nil)
        cardDetails.append(CardDetail(card: card, activity: [activity], messages: [message]))
        return refreshed(card)
    }

    func cards() async throws -> [LoyaltyCard] {
        CardSorter.closestToRewardFirst(cardDetails.map { refreshed($0.card) })
    }

    func cardDetail(id: String) async throws -> CardDetail {
        guard var detail = cardDetails.first(where: { $0.card.id == id }) else {
            throw APIError.notFound("That card doesn't exist.")
        }
        detail.card = refreshed(detail.card)
        return detail
    }

    func setMarketingOptIn(cardID: String, isOptedIn: Bool) async throws -> LoyaltyCard {
        guard let index = cardDetails.firstIndex(where: { $0.card.id == cardID }) else {
            throw APIError.notFound("That card doesn't exist.")
        }
        cardDetails[index].card.marketingOptIn = isOptedIn
        return refreshed(cardDetails[index].card)
    }

    func leave(cardID: String) async throws {
        guard cardDetails.contains(where: { $0.card.id == cardID }) else {
            throw APIError.notFound("That card doesn't exist.")
        }
        cardDetails.removeAll { $0.card.id == cardID }
    }

    func pass(cardID: String) async throws -> Data {
        throw APIError.walletPassesUnavailable
    }

    func messages(since date: Date?) async throws -> [LoopMessage] {
        let all = cardDetails.flatMap(\.messages).sorted { $0.sentAt > $1.sentAt }
        guard let date else { return Array(all.prefix(100)) }
        return Array(all.filter { $0.sentAt > date }.prefix(100))
    }

    func savings() async throws -> Savings {
        // Only count businesses the sample user still has a card for.
        let joined = Set(cardDetails.map(\.card.businessID))
        let shares = fixtureSavings.byBusiness.filter { joined.contains($0.businessID) }
        let total = shares.reduce(0) { $0 + $1.savedCents }
        return Savings(
            currency: fixtureSavings.currency,
            totalSavedCents: total,
            thisMonthCents: min(fixtureSavings.thisMonthCents, total),
            rewardsRedeemed: shares.reduce(0) { $0 + $1.rewardsRedeemed },
            byBusiness: shares)
    }

    func submitTap(url: URL) async throws -> TapResult {
        TapResult(
            outcome: .invalid,
            message: "Taps only work with a live Loop server. This is sample data.",
            card: nil,
            stampsEarned: 0,
            rewardEarned: false,
            retryAfterSeconds: nil)
    }

    func completeTap(session: String, action: TapResult.Completion) async throws -> TapResult {
        try await submitTap(url: URL(filePath: "/"))
    }

    func updatePushToken(_ pushToken: String?) async throws {}

    /// Sample data is never the user's own, so it never sets off a nearby alert.
    func triggerNearbyPromotion(id: String) async throws -> NearbyPromotionTrigger {
        NearbyPromotionTrigger(message: nil, reason: "ended")
    }

    // MARK: - Helpers

    /// A summary with the parts the server computes per request: membership, distance, opening status.
    private func summary(for detail: BusinessDetail, near coordinate: Coordinate?) -> BusinessSummary {
        var summary = detail.summary
        summary.membership = cardDetails.first { $0.card.businessID == detail.id }.map { membership(for: $0.card) }
        summary.distanceMeters = coordinate.map { $0.distance(to: summary.coordinate) }
        let status = OpeningHours(days: detail.hours).status(at: now(), calendar: calendar, locale: locale)
        summary.isOpenNow = status?.isOpen
        summary.todayHours = status?.todayText
        return summary
    }

    private func membership(for card: LoyaltyCard) -> MembershipSummary {
        MembershipSummary(
            cardID: card.id,
            stamps: card.stamps,
            stampsRequired: card.stampsRequired,
            rewardsAvailable: card.rewardsAvailable)
    }

    /// The card with its embedded business brought up to date.
    private func refreshed(_ card: LoyaltyCard) -> LoyaltyCard {
        guard let detail = businesses.first(where: { $0.id == card.businessID }) else { return card }
        var card = card
        card.business = summary(for: detail, near: nil)
        return card
    }

    private static func makeScanCode() -> String {
        let alphabet = Array("ABCDEFGHJKMNPQRSTVWXYZ23456789")
        func group() -> String {
            String((0..<4).compactMap { _ in alphabet.randomElement() })
        }
        return "LP-\(group())-\(group())"
    }
}
