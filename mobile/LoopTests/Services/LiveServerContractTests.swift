import Foundation
import Testing

@testable import Loop

/// Walks every endpoint of a running Loop server with the app's real client and decoders.
///
/// Skipped unless a server address is supplied:
///
///     TEST_RUNNER_LOOP_LIVE_SERVER=http://localhost:3000 xcodebuild test -scheme Loop \
///       -destination 'platform=iOS Simulator,name=iPhone 17' -only-testing:LoopTests/LiveServerContractTests
///
/// It registers a throwaway device, joins a business, and leaves it again.
@Suite(.enabled(if: LiveServer.baseURL != nil, "Set TEST_RUNNER_LOOP_LIVE_SERVER to a server address."))
struct LiveServerContractTests {
    @Test func theServerSpeaksTheContract() async throws {
        let baseURL = try #require(LiveServer.baseURL)
        let api = LiveLoopAPI(baseURL: baseURL, tokenStore: InMemoryDeviceTokenStore(), appVersion: "contract-test")

        // Health
        let health = try await api.health()
        #expect(health.ok)

        // Businesses, with and without a location
        let businesses = try await api.businesses(near: nil, category: nil, query: nil)
        try #require(!businesses.isEmpty, "The server has no live businesses to test with.")
        #expect(businesses.allSatisfy { $0.distanceMeters == nil })
        #expect(businesses.allSatisfy { $0.membership == nil }, "A new device shouldn't be a member anywhere.")

        let nearby = try await api.businesses(near: .campusFallback, category: nil, query: nil)
        let distances = nearby.compactMap(\.distanceMeters)
        #expect(distances.count == nearby.count)
        #expect(distances == distances.sorted())

        let business = try #require(businesses.first)
        let filtered = try await api.businesses(near: nil, category: business.category, query: nil)
        #expect(filtered.allSatisfy { $0.category == business.category })
        let searched = try await api.businesses(near: nil, category: nil, query: business.name)
        #expect(searched.contains { $0.id == business.id })

        // Business detail
        let detail = try await api.business(id: business.id, near: nil)
        #expect(detail.id == business.id)
        #expect(detail.hours.count == 7)
        #expect(Set(detail.hours.map(\.day)) == Set(0...6))

        // Join, twice
        let card = try await api.join(businessID: business.id, marketingOptIn: true)
        #expect(card.businessID == business.id)
        #expect(card.business.membership?.cardID == card.id)
        #expect(card.stampsRequired == business.program.stampsRequired)
        #expect(card.rewardsAvailable == card.rewards.count)
        #expect(!card.scanCode.isEmpty)
        #expect(card.webCardURL != nil)
        #expect(card.marketingOptIn)
        if let referral = card.referral {
            // A new card's invite link: shareable, and nobody has used it yet.
            #expect(referral.url != nil)
            #expect(referral.friendStartStamps >= referral.friendStamps)
            #expect(referral.friendsJoined == 0)
            #expect(referral.friendsRewarded == 0)
        }
        let again = try await api.join(businessID: business.id, marketingOptIn: true)
        #expect(again.id == card.id)

        // Cards
        let cards = try await api.cards()
        #expect(cards.map(\.id) == [card.id])
        let cardDetail = try await api.cardDetail(id: card.id)
        #expect(cardDetail.card.id == card.id)
        #expect(cardDetail.activity.map(\.occurredAt) == cardDetail.activity.map(\.occurredAt).sorted(by: >))

        let joinedBusiness = try await api.business(id: business.id, near: nil)
        #expect(joinedBusiness.summary.membership?.cardID == card.id)

        // Nearby promotions: every spot is a real circle, and an unknown promotion is a 404.
        for promotion in card.nearbyPromotions {
            #expect(!promotion.spots.isEmpty)
            #expect(promotion.spots.allSatisfy { $0.isWatchable && (100...1000).contains($0.radiusMeters) })
        }
        await #expect(throws: APIError.notFound("That promotion doesn't exist.")) {
            try await api.triggerNearbyPromotion(id: "cmp_does_not_exist")
        }
        if let promotion = card.nearbyPromotions.first {
            let answer = try await api.triggerNearbyPromotion(id: promotion.id)
            #expect((answer.message == nil) != (answer.reason == nil))
            if let shown = answer.message {
                #expect(shown.shownAsNearbyAlert)
                #expect(shown.cardID == card.id)
                #expect(try await api.messages(since: nil).first { $0.id == shown.id }?.shownAsNearbyAlert == true)
                // The alert never changes the card's latest message, so the Wallet pass stays quiet.
                #expect(try await api.cardDetail(id: card.id).card.latestMessage == card.latestMessage)
            }
        }

        // Opt out
        let optedOut = try await api.setMarketingOptIn(cardID: card.id, isOptedIn: false)
        #expect(!optedOut.marketingOptIn)

        // Messages and savings
        let messages = try await api.messages(since: nil)
        #expect(messages.map(\.sentAt) == messages.map(\.sentAt).sorted(by: >))
        #expect(messages.allSatisfy { $0.cardID == card.id })
        #expect(try await api.messages(since: .now.addingTimeInterval(60)).isEmpty)
        let savings = try await api.savings()
        #expect(savings.totalSavedCents == 0)
        #expect(savings.byBusiness.isEmpty)

        // Wallet pass: either real bytes or the documented error, matching what health says
        do {
            let pass = try await api.pass(cardID: card.id)
            #expect(health.walletPassesEnabled)
            #expect(!pass.isEmpty)
        } catch let error as APIError {
            #expect(error == .walletPassesUnavailable)
            #expect(!health.walletPassesEnabled)
            #expect(!card.walletPassAvailable)
        }

        // A link that isn't a real tap is rejected politely
        let bogusTap = try #require(URL(string: baseURL.absoluteString + "/t/not-a-real-key"))
        let tap = try await api.submitTap(url: bogusTap)
        #expect(tap.outcome == .invalid)
        #expect(tap.card == nil)

        // Push token
        try await api.updatePushToken(nil)

        // Errors
        await #expect(throws: APIError.self) {
            try await api.business(id: "biz_does_not_exist", near: nil)
        }
        await #expect(throws: APIError.self) {
            try await api.cardDetail(id: "crd_does_not_exist")
        }

        // Leave
        try await api.leave(cardID: card.id)
        #expect(try await api.cards().isEmpty)
    }

    @Test func anUnknownTokenIsRejectedThenReplaced() async throws {
        let baseURL = try #require(LiveServer.baseURL)
        let tokenStore = InMemoryDeviceTokenStore()
        tokenStore.setToken("ldt_this_token_was_never_issued", forServer: baseURL)
        let api = LiveLoopAPI(baseURL: baseURL, tokenStore: tokenStore, appVersion: "contract-test")

        // The server answers 401, the client registers again, and the call succeeds.
        #expect(try await api.cards().isEmpty)
        #expect(tokenStore.token(forServer: baseURL) != "ldt_this_token_was_never_issued")
    }
}
