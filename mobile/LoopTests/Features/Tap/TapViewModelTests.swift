import Foundation
import Testing

@testable import Loop

@MainActor
struct TapViewModelTests {
    private let link = URL(string: "https://loop.example/t/k_demo?k=abc") ?? URL(filePath: "/")

    /// A server whose only job is to answer taps with a canned result.
    private actor TapServer: LoopAPI {
        let result: TapResult
        private let backing: SampleLoopAPI
        private(set) var submittedURLs: [URL] = []

        init(result: TapResult, fixtures: SampleFixtures) {
            self.result = result
            backing = SampleLoopAPI(fixtures: fixtures)
        }

        func submitTap(url: URL) async throws -> TapResult {
            submittedURLs.append(url)
            return result
        }

        private(set) var completions: [TapResult.Completion] = []
        private var completionResult: TapResult?

        func setCompletionResult(_ result: TapResult) {
            completionResult = result
        }

        func completeTap(session: String, action: TapResult.Completion) async throws -> TapResult {
            completions.append(action)
            return completionResult ?? result
        }

        func health() async throws -> HealthStatus {
            HealthStatus(ok: true, name: "loop", version: "test", walletPassesEnabled: false)
        }

        func businesses(
            near coordinate: Coordinate?, category: BusinessCategory?, query: String?
        ) async throws -> [BusinessSummary] {
            try await backing.businesses(near: coordinate, category: category, query: query)
        }

        func business(id: String, near coordinate: Coordinate?) async throws -> BusinessDetail {
            try await backing.business(id: id, near: coordinate)
        }

        func join(businessID: String, marketingOptIn: Bool) async throws -> LoyaltyCard {
            try await backing.join(businessID: businessID, marketingOptIn: marketingOptIn)
        }

        func cards() async throws -> [LoyaltyCard] { try await backing.cards() }
        func cardDetail(id: String) async throws -> CardDetail { try await backing.cardDetail(id: id) }

        func setMarketingOptIn(cardID: String, isOptedIn: Bool) async throws -> LoyaltyCard {
            try await backing.setMarketingOptIn(cardID: cardID, isOptedIn: isOptedIn)
        }

        func leave(cardID: String) async throws { try await backing.leave(cardID: cardID) }
        func pass(cardID: String) async throws -> Data { try await backing.pass(cardID: cardID) }
        func messages(since date: Date?) async throws -> [LoopMessage] { try await backing.messages(since: date) }
        func savings() async throws -> Savings { try await backing.savings() }
        func updatePushToken(_ pushToken: String?) async throws {}

        func triggerNearbyPromotion(id: String) async throws -> NearbyPromotionTrigger {
            try await backing.triggerNearbyPromotion(id: id)
        }
    }

    private func makeStore(result: TapResult) async throws -> (store: LoopStore, server: TapServer) {
        let fixtures = try SampleFixtures.load()
        let server = TapServer(result: result, fixtures: fixtures)
        let store = LoopStore(
            serverURL: TestStores.serverURL,
            live: server,
            sample: SampleLoopAPI(fixtures: fixtures),
            snapshots: InMemorySnapshotStore(),
            reconnectInterval: .seconds(60))
        await store.start()
        return (store, server)
    }

    @Test func aStampUpdatesTheCardAndRemembersWhereItStarted() async throws {
        let stamped: APIResponse.Tap = try TestData.decodeFixture("tap-result")
        let (store, server) = try await makeStore(result: stamped.result)
        #expect(store.card(id: "crd_library_cafe")?.stamps == 7)
        let model = TapViewModel(url: link, store: store)
        #expect(model.phase == .submitting)

        await model.submit()

        #expect(model.phase == .finished(stamped.result))
        #expect(model.stampsBeforeTap == 7)
        #expect(store.card(id: "crd_library_cafe")?.stamps == 8)
        #expect(store.business(id: "biz_library_cafe")?.membership?.stamps == 8)
        #expect(await server.submittedURLs == [link])
        store.stop()
    }

    @Test func aRejectedTapIsStillAResult() async throws {
        let cooldown = TapResult(
            outcome: .cooldown, message: "Already stamped.", card: nil, stampsEarned: 0, rewardEarned: false,
            retryAfterSeconds: 600)
        let (store, _) = try await makeStore(result: cooldown)
        let model = TapViewModel(url: link, store: store)

        await model.submit()

        #expect(model.phase == .finished(cooldown))
        #expect(model.stampsBeforeTap == 0)
        store.stop()
    }

    @Test func aWaitingRewardAsksBeforeChangingAnything() async throws {
        let waiting = TapResult(
            outcome: .rewardAvailable, message: "Your free coffee is ready.", card: nil, stampsEarned: 0,
            rewardEarned: false, retryAfterSeconds: nil, tapSession: "ts_demo")
        let redeemed = TapResult(
            outcome: .redeemed, message: "Enjoy your free coffee!", card: nil, stampsEarned: 0,
            rewardEarned: false, retryAfterSeconds: nil)
        let (store, server) = try await makeStore(result: waiting)
        await server.setCompletionResult(redeemed)
        let model = TapViewModel(url: link, store: store)

        await model.submit()
        #expect(model.phase == .finished(waiting))
        #expect(await server.completions.isEmpty)

        await model.complete(.redeem)
        #expect(model.phase == .finished(redeemed))
        #expect(await server.completions == [.redeem])

        // Nothing is waiting any more, so a second answer goes nowhere.
        await model.complete(.stamp)
        #expect(await server.completions == [.redeem])
        store.stop()
    }

    @Test func aTapThatCannotBeSentFails() async throws {
        let (store, server) = try await TestStores.live()
        await server.setReachable(false)
        let model = TapViewModel(url: link, store: store)

        await model.submit()

        #expect(model.phase == .failed("You're offline. This needs a connection to the Loop server."))
        store.stop()
    }
}
