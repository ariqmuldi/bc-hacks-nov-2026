import Foundation
import Testing

@testable import Loop

/// Covers the rule that decides what's on screen when the server can't be reached.
@MainActor
struct LoopStoreTests {
    private let serverURL = URL(string: "http://localhost:3000") ?? URL(filePath: "/")

    /// "Live" data that can't be confused with the bundled sample data.
    private func liveFixtures() -> SampleFixtures {
        let business = TestData.business(id: "biz_live", name: "Live Café")
        let detail = BusinessDetail(
            summary: business, description: "Live.", phone: nil, website: nil,
            hours: (0..<7).map { DayHours(day: $0, opens: "08:00", closes: "17:00") }, offers: [], terms: "Terms.")
        let card = TestData.card(id: "crd_live", business: business, stamps: 4)
        let message = TestData.message(id: "msg_live_1", cardID: "crd_live", businessID: "biz_live")
        return SampleFixtures(
            businesses: [detail],
            cardDetails: [CardDetail(card: card, activity: [], messages: [message])],
            savings: .empty)
    }

    private func makeStore(
        isReachable: Bool, snapshot: StoreSnapshot? = nil
    ) throws -> (store: LoopStore, server: SwitchableLoopAPI, snapshots: InMemorySnapshotStore) {
        let server = SwitchableLoopAPI(fixtures: liveFixtures(), isReachable: isReachable)
        let snapshots = InMemorySnapshotStore(snapshot: snapshot)
        let store = LoopStore(
            serverURL: serverURL,
            live: server,
            sample: SampleLoopAPI(fixtures: try SampleFixtures.load()),
            snapshots: snapshots,
            reconnectInterval: .milliseconds(20))
        return (store, server, snapshots)
    }

    private func savedSnapshot() -> StoreSnapshot {
        let business = TestData.business(id: "biz_saved", name: "Saved Café")
        return StoreSnapshot(
            serverURL: serverURL.absoluteString,
            savedAt: TestData.now,
            businesses: [business],
            cards: [TestData.card(id: "crd_saved", business: business)],
            messages: [TestData.message(id: "msg_saved", cardID: "crd_saved", businessID: "biz_saved")],
            savings: .empty)
    }

    /// Waits for the store's reconnect loop, which runs on its own schedule.
    private func waitUntil(_ condition: @MainActor () -> Bool) async {
        for _ in 0..<200 where !condition() {
            try? await Task.sleep(for: .milliseconds(10))
        }
    }

    // MARK: - Source

    @Test func startsOutConnecting() throws {
        let store = try makeStore(isReachable: true).store
        #expect(store.source == .connecting)
        #expect(!store.hasLoaded)
    }

    @Test func goesLiveWhenTheServerAnswers() async throws {
        let (store, _, snapshots) = try makeStore(isReachable: true)
        await store.start()

        #expect(store.source == .live)
        #expect(store.hasLoaded)
        #expect(store.businesses.map(\.id) == ["biz_live"])
        #expect(store.cards.map(\.id) == ["crd_live"])
        #expect(store.messages.map(\.id) == ["msg_live_1"])
        #expect(store.isWalletPassSigningEnabled)
        #expect(store.unreachableReason == nil)

        let saved = try #require(await snapshots.load(forServer: serverURL))
        #expect(saved.cards.map(\.id) == ["crd_live"])
        store.stop()
    }

    @Test func fallsBackToSampleDataWhenTheServerHasNeverBeenReached() async throws {
        let (store, _, snapshots) = try makeStore(isReachable: false)
        await store.start()

        #expect(store.source == .sample)
        #expect(store.hasLoaded)
        #expect(store.businesses.count == 12)
        #expect(store.cards.count == 3)
        #expect(store.unreachableReason != nil)
        // Sample data must never be saved as if it were the user's own.
        #expect(await snapshots.load(forServer: serverURL) == nil)
        store.stop()
    }

    @Test func showsSavedDataWhenTheServerGoesAway() async throws {
        let (store, _, _) = try makeStore(isReachable: false, snapshot: savedSnapshot())
        await store.start()

        #expect(store.source == .offline(lastUpdated: TestData.now))
        #expect(store.businesses.map(\.id) == ["biz_saved"])
        #expect(store.cards.map(\.id) == ["crd_saved"])
        #expect(store.messages.map(\.id) == ["msg_saved"])
        store.stop()
    }

    @Test func blocksChangesWhileOffline() async throws {
        let (store, _, _) = try makeStore(isReachable: false, snapshot: savedSnapshot())
        await store.start()

        await #expect(throws: APIError.offline) {
            try await store.join(businessID: "biz_saved", marketingOptIn: true)
        }
        await #expect(throws: APIError.offline) {
            try await store.leave(cardID: "crd_saved")
        }
        #expect(store.cards.map(\.id) == ["crd_saved"])
        store.stop()
    }

    @Test func ignoresASnapshotFromAnotherServer() async throws {
        let other = StoreSnapshot(
            serverURL: "https://elsewhere.example", savedAt: TestData.now, businesses: [], cards: [], messages: [],
            savings: nil)
        let (store, _, _) = try makeStore(isReachable: false, snapshot: other)
        await store.start()
        #expect(store.source == .sample)
        store.stop()
    }

    @Test func reconnectsOnItsOwnAndReplacesTheSampleData() async throws {
        let (store, server, _) = try makeStore(isReachable: false)
        await store.start()
        #expect(store.source == .sample)

        await server.setReachable(true)
        await waitUntil { store.source == .live && store.hasLoaded }

        #expect(store.source == .live)
        #expect(store.businesses.map(\.id) == ["biz_live"])
        #expect(store.cards.map(\.id) == ["crd_live"])
        store.stop()
    }

    @Test func dropsToOfflineWhenACallFailsMidSession() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        #expect(store.source == .live)

        await server.setReachable(false)
        await store.refreshCards()

        guard case .offline = store.source else {
            Issue.record("Expected the store to go offline, got \(store.source).")
            return
        }
        // The live data stays on screen.
        #expect(store.cards.map(\.id) == ["crd_live"])
        store.stop()
    }

    @Test func explainsWhyTheServerCouldNotBeUsed() {
        #expect(
            LoopStore.connectionFailureReason(for: APIError.unreachable("Could not connect to the server."))
                == "Could not connect to the server.")
        // Another app answering on the same port is not a Loop server.
        let reason = LoopStore.connectionFailureReason(for: APIError.notFound("We couldn't find that."))
        #expect(reason.contains("not a Loop server"))
        #expect(reason.contains("We couldn't find that."))
    }

    // MARK: - Changes

    @Test func joiningAddsTheCardAndMarksTheBusiness() async throws {
        let (store, _, _) = try makeStore(isReachable: false)
        await store.start()
        #expect(store.business(id: "biz_rise_crumb")?.membership == nil)

        let card = try await store.join(businessID: "biz_rise_crumb", marketingOptIn: true)

        #expect(store.card(id: card.id) != nil)
        #expect(store.card(forBusinessID: "biz_rise_crumb")?.id == card.id)
        #expect(store.business(id: "biz_rise_crumb")?.membership?.cardID == card.id)
        #expect(store.cards.count == 4)
        store.stop()
    }

    @Test func leavingRemovesTheCardItsMessagesAndTheMembership() async throws {
        let (store, _, _) = try makeStore(isReachable: false)
        await store.start()

        try await store.leave(cardID: "crd_noodle_theory")

        #expect(store.card(id: "crd_noodle_theory") == nil)
        #expect(store.messages.allSatisfy { $0.cardID != "crd_noodle_theory" })
        #expect(store.business(id: "biz_noodle_theory")?.membership == nil)
        store.stop()
    }

    @Test func optingOutUpdatesTheCard() async throws {
        let (store, _, _) = try makeStore(isReachable: false)
        await store.start()
        try await store.setMarketingOptIn(cardID: "crd_tidewater_tea", isOptedIn: false)
        #expect(store.card(id: "crd_tidewater_tea")?.marketingOptIn == false)
        store.stop()
    }

    // MARK: - Messages

    @Test func theFirstLoadIsNotReportedAsNew() async throws {
        let (store, _, _) = try makeStore(isReachable: true)
        let fresh = await store.start()
        #expect(fresh.isEmpty)
        #expect(store.messages.count == 1)
        store.stop()
    }

    @Test func pollingReturnsOnlyMessagesThatJustArrived() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        #expect(await store.pollMessages().isEmpty)

        let newer = TestData.message(
            id: "msg_live_2", cardID: "crd_live", businessID: "biz_live", kind: .marketing,
            sentAt: TestData.now.addingTimeInterval(60))
        await server.deliver(newer)

        #expect(await store.pollMessages().map(\.id) == ["msg_live_2"])
        #expect(store.messages.map(\.id) == ["msg_live_2", "msg_live_1"])
        #expect(await store.pollMessages().isEmpty)
        store.stop()
    }

    @Test func aFullRefreshReportsMessagesThatArrivedSinceTheSnapshot() async throws {
        let server = SwitchableLoopAPI(fixtures: liveFixtures())
        let known = StoreSnapshot(
            serverURL: serverURL.absoluteString, savedAt: TestData.now, businesses: [], cards: [], messages: [],
            savings: nil)
        let store = LoopStore(
            serverURL: serverURL, live: server, sample: SampleLoopAPI(fixtures: try SampleFixtures.load()),
            snapshots: InMemorySnapshotStore(snapshot: known))

        // The snapshot knew about no messages, so the server's one message is new.
        #expect(await store.start().map(\.id) == ["msg_live_1"])
        store.stop()
    }

    // MARK: - Nearby promotions

    private func nearbyMessage(id: String = "msg_nearby") -> LoopMessage {
        TestData.message(
            id: id, cardID: "crd_live", businessID: "biz_live", kind: .marketing,
            sentAt: TestData.now.addingTimeInterval(120), shownAsNearbyAlert: true)
    }

    @Test func aNearbyPromotionMessageGoesStraightIntoTheInbox() async throws {
        let (store, server, snapshots) = try makeStore(isReachable: true)
        await store.start()
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())

        let message = await store.triggerNearbyPromotion(id: "cmp_1")

        #expect(message?.id == "msg_nearby")
        #expect(store.messages.map(\.id) == ["msg_nearby", "msg_live_1"])
        #expect(await server.triggeredPromotionIDs == ["cmp_1"])
        let saved = try #require(await snapshots.load(forServer: serverURL))
        #expect(saved.messages.map(\.id) == ["msg_nearby", "msg_live_1"])
        // The server records it too, but it's already known, so it isn't reported as new again.
        #expect(await store.refreshAll().isEmpty)
        #expect(await store.pollMessages().isEmpty)
        #expect(store.messages.map(\.id) == ["msg_nearby", "msg_live_1"])
        store.stop()
    }

    @Test func triggeringTheSameMessageTwiceKeepsOneCopy() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())

        _ = await store.triggerNearbyPromotion(id: "cmp_1")
        _ = await store.triggerNearbyPromotion(id: "cmp_1")
        #expect(store.messages.map(\.id) == ["msg_nearby", "msg_live_1"])
        store.stop()
    }

    @Test func aSuppressedPromotionShowsNothingAndIsNotAnError() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        await server.suppressNearbyPromotion(id: "cmp_1", reason: "frequency_cap")

        #expect(await store.triggerNearbyPromotion(id: "cmp_1") == nil)
        #expect(store.messages.map(\.id) == ["msg_live_1"])
        #expect(store.errorMessage == nil)
        #expect(store.source == .live)
        store.stop()
    }

    @Test func aPromotionTheServerDoesNotKnowShowsNothingAndIsNotAnError() async throws {
        let (store, server, snapshots) = try makeStore(isReachable: true)
        await store.start()

        #expect(await store.triggerNearbyPromotion(id: "cmp_gone") == nil)
        #expect(await server.triggeredPromotionIDs == ["cmp_gone"])
        #expect(store.errorMessage == nil)
        #expect(store.source == .live)
        // An error would stop the snapshot from being saved; this one mustn't.
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())
        _ = await store.triggerNearbyPromotion(id: "cmp_1")
        #expect(try #require(await snapshots.load(forServer: serverURL)).messages.first?.id == "msg_nearby")
        store.stop()
    }

    @Test func anUnreachableServerShowsNothing() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())
        await server.setReachable(false)

        #expect(await store.triggerNearbyPromotion(id: "cmp_1") == nil)
        #expect(store.messages.map(\.id) == ["msg_live_1"])
        guard case .offline = store.source else {
            Issue.record("Expected the store to go offline, got \(store.source).")
            return
        }
        store.stop()
    }

    /// The server may have sent the message and only the answer got lost. It answers a repeat
    /// with the same message, so asking once more is safe.
    @Test(arguments: [
        APIError.unreachable("The request timed out.") as any Error,
        URLError(.timedOut) as any Error,
    ])
    func aLostAnswerIsAskedForOnceMore(failure: any Error) async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())
        await server.failNextNearbyTriggers(with: [failure])

        #expect(await store.triggerNearbyPromotion(id: "cmp_1")?.id == "msg_nearby")
        #expect(await server.triggeredPromotionIDs == ["cmp_1", "cmp_1"])
        #expect(store.messages.map(\.id) == ["msg_nearby", "msg_live_1"])
        #expect(store.source == .live)
        store.stop()
    }

    @Test func aLostAnswerIsAskedForOnceMoreBeforeTheStoreStarts() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())
        await server.failNextNearbyTriggers(with: [APIError.unreachable("The request timed out.")])

        #expect(await store.triggerNearbyPromotion(id: "cmp_1")?.id == "msg_nearby")
        #expect(await server.triggeredPromotionIDs == ["cmp_1", "cmp_1"])
        store.stop()
    }

    @Test func aLostAnswerIsAskedForOnlyOnceMore() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())
        let lost = APIError.unreachable("The request timed out.")
        await server.failNextNearbyTriggers(with: [lost, lost, lost])

        #expect(await store.triggerNearbyPromotion(id: "cmp_1") == nil)
        #expect(await server.triggeredPromotionIDs == ["cmp_1", "cmp_1"])
        store.stop()
    }

    /// An HTTP error is the server's answer, so asking again wouldn't change it.
    @Test func anErrorFromTheServerIsNotAskedAgain() async throws {
        let (store, server, _) = try makeStore(isReachable: true)
        await store.start()
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())
        await server.failNextNearbyTriggers(with: [APIError.server("Something went wrong on the server (500).")])

        #expect(await store.triggerNearbyPromotion(id: "cmp_1") == nil)
        #expect(await server.triggeredPromotionIDs == ["cmp_1"])
        #expect(store.source == .live)
        store.stop()
    }

    @Test func whileOfflineTheServerIsStillAskedBecauseItMayBeBack() async throws {
        let (store, server, _) = try makeStore(isReachable: false, snapshot: savedSnapshot())
        await store.start()
        #expect(store.source == .offline(lastUpdated: TestData.now))
        await server.setReachable(true)
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())

        #expect(await store.triggerNearbyPromotion(id: "cmp_1")?.id == "msg_nearby")
        #expect(store.messages.map(\.id) == ["msg_nearby", "msg_saved"])
        store.stop()
    }

    @Test func beforeTheStoreStartsTheServerIsAskedDirectly() async throws {
        // A region event can relaunch the app in the background before anything else runs.
        let (store, server, snapshots) = try makeStore(isReachable: true)
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())

        #expect(await store.triggerNearbyPromotion(id: "cmp_1")?.id == "msg_nearby")
        #expect(store.source == .connecting)
        // Nothing is saved over the real snapshot before it has been loaded.
        #expect(await snapshots.load(forServer: serverURL) == nil)
        store.stop()
    }

    @Test func beforeTheStoreStartsAnUnreachableServerDoesNotSwitchToSampleData() async throws {
        let (store, server, _) = try makeStore(isReachable: false)
        await server.answerNearbyPromotion(id: "cmp_1", with: nearbyMessage())

        #expect(await store.triggerNearbyPromotion(id: "cmp_1") == nil)
        #expect(store.source == .connecting)
        #expect(!store.hasLoaded)
        #expect(store.cards.isEmpty)
        store.stop()
    }

    @Test func sampleDataNeverAlerts() async throws {
        let (store, server, _) = try makeStore(isReachable: false)
        await store.start()
        #expect(store.source == .sample)

        #expect(await store.triggerNearbyPromotion(id: "cmp_tidewater_nearby") == nil)
        #expect(await server.triggeredPromotionIDs.isEmpty)
        store.stop()
    }

    @Test func theSampleServerNeverAlertsEither() async throws {
        let sample = SampleLoopAPI(fixtures: try SampleFixtures.load())
        let answer = try await sample.triggerNearbyPromotion(id: "cmp_tidewater_nearby")
        #expect(answer.message == nil)
        #expect(answer.reason == "ended")
    }

    @Test func pollingDoesNothingOnSampleData() async throws {
        let (store, _, _) = try makeStore(isReachable: false)
        await store.start()
        #expect(await store.pollMessages().isEmpty)
        store.stop()
    }
}
