import Foundation
import Testing

@testable import Loop

/// Exercises the real client against a stubbed `URLSession`.
struct LiveLoopAPITests {
    private struct Harness {
        let host: String
        let baseURL: URL
        let tokenStore: InMemoryDeviceTokenStore
        let api: LiveLoopAPI

        var requests: [StubURLProtocol.RecordedRequest] {
            StubURLProtocol.requests(forHost: host)
        }
    }

    private func makeHarness(
        token: String? = "ldt_existing", handler: @escaping StubURLProtocol.Handler
    ) throws -> Harness {
        let host = StubURLProtocol.makeHost()
        let baseURL = try #require(URL(string: "https://\(host)"))
        let tokenStore = InMemoryDeviceTokenStore()
        if let token {
            tokenStore.setToken(token, forServer: baseURL)
        }
        StubURLProtocol.register(host: host, handler: handler)
        let api = LiveLoopAPI(
            baseURL: baseURL, tokenStore: tokenStore, appVersion: "9.9.9", session: StubURLProtocol.makeSession())
        return Harness(host: host, baseURL: baseURL, tokenStore: tokenStore, api: api)
    }

    private func fixture(_ name: String, statusCode: Int = 200) throws -> StubURLProtocol.Response {
        StubURLProtocol.Response(statusCode: statusCode, body: try SampleFixtures.data(named: name))
    }

    // MARK: - Decoding

    @Test func decodesEveryEndpointFromTheContractExamples() async throws {
        let harness = try makeHarness { request in
            let name: String
            switch (request.method, request.path) {
            case ("GET", "/api/v1/health"): name = "health"
            case ("GET", "/api/v1/businesses"): name = "businesses"
            case ("GET", "/api/v1/cards"): name = "cards"
            case ("GET", "/api/v1/messages"): name = "messages"
            case ("GET", "/api/v1/savings"): name = "savings"
            case ("POST", "/api/v1/taps"): name = "tap-result"
            default: name = "error"
            }
            return StubURLProtocol.Response(
                statusCode: name == "error" ? 404 : 200, body: try SampleFixtures.data(named: name))
        }

        #expect(try await harness.api.health().name == "loop")
        #expect(try await harness.api.businesses(near: nil, category: nil, query: nil).count == 12)
        #expect(try await harness.api.cards().count == 3)
        #expect(try await harness.api.messages(since: nil).count == 7)
        #expect(try await harness.api.savings().totalSavedCents == 3250)
        let link = try #require(URL(string: "https://loop.example/t/k_1?k=abc"))
        #expect(try await harness.api.submitTap(url: link).outcome == .stamped)
    }

    @Test func decodesSingleObjectsOutOfTheirEnvelopes() async throws {
        struct BusinessDetails: Decodable {
            let businesses: [BusinessDetail]
        }
        struct CardDetails: Decodable {
            let details: [CardDetail]
        }
        let business = try #require(
            TestData.decodeFixture("business-details", as: BusinessDetails.self).businesses.first)
        let cardDetail = try #require(TestData.decodeFixture("card-details", as: CardDetails.self).details.first)
        let encoder = LoopJSON.makeEncoder()
        let businessBody = try encoder.encode(APIResponse.Business(business: business))
        let cardBody = try encoder.encode(APIResponse.Card(card: cardDetail.card))
        let detailBody = try encoder.encode(cardDetail)

        let harness = try makeHarness { request in
            switch (request.method, request.path) {
            case ("GET", "/api/v1/businesses/\(business.id)"):
                return StubURLProtocol.Response(body: businessBody)
            case ("POST", "/api/v1/businesses/\(business.id)/join"):
                return StubURLProtocol.Response(statusCode: 201, body: cardBody)
            case ("GET", "/api/v1/cards/\(cardDetail.card.id)"):
                return StubURLProtocol.Response(body: detailBody)
            case ("PATCH", "/api/v1/cards/\(cardDetail.card.id)"):
                return StubURLProtocol.Response(body: cardBody)
            case ("DELETE", "/api/v1/cards/\(cardDetail.card.id)"):
                return StubURLProtocol.Response(statusCode: 204)
            case ("PATCH", "/api/v1/devices/me"):
                return .json("{\"ok\":true}")
            default:
                return .json(
                    "{\"error\":{\"code\":\"not_found\",\"message\":\"Unexpected request.\"}}", statusCode: 404)
            }
        }

        #expect(try await harness.api.business(id: business.id, near: nil) == business)
        #expect(try await harness.api.join(businessID: business.id, marketingOptIn: true) == cardDetail.card)
        #expect(try await harness.api.cardDetail(id: cardDetail.card.id) == cardDetail)
        #expect(
            try await harness.api.setMarketingOptIn(cardID: cardDetail.card.id, isOptedIn: false) == cardDetail.card)
        try await harness.api.leave(cardID: cardDetail.card.id)
        try await harness.api.updatePushToken("a1b2")
        #expect(harness.requests.map(\.method) == ["GET", "POST", "GET", "PATCH", "DELETE", "PATCH"])
    }

    @Test func passReturnsTheRawBytes() async throws {
        let passBytes = Data([0x50, 0x4B, 0x03, 0x04, 0x01])
        let harness = try makeHarness { _ in
            StubURLProtocol.Response(body: passBytes, headers: ["Content-Type": "application/vnd.apple.pkpass"])
        }
        #expect(try await harness.api.pass(cardID: "crd_1") == passBytes)
        #expect(harness.requests.first?.headers["Accept"] == "application/vnd.apple.pkpass")
    }

    // MARK: - Device token

    @Test func registersOnceThenSendsTheToken() async throws {
        let harness = try makeHarness(token: nil) { request in
            if request.path == "/api/v1/devices" {
                return StubURLProtocol.Response(
                    statusCode: 201, body: try SampleFixtures.data(named: "device-registration"))
            }
            return StubURLProtocol.Response(body: try SampleFixtures.data(named: "cards"))
        }

        async let first = harness.api.cards()
        async let second = harness.api.cards()
        _ = try await (first, second)

        let registrations = harness.requests.filter { $0.path == "/api/v1/devices" }
        #expect(registrations.count == 1)
        #expect(registrations.first?.method == "POST")
        #expect(registrations.first?.headers["Authorization"] == nil)

        let cardRequests = harness.requests.filter { $0.path == "/api/v1/cards" }
        #expect(cardRequests.count == 2)
        #expect(cardRequests.allSatisfy { $0.headers["Authorization"] == "Bearer ldt_sample_3f9c2b7a" })
        #expect(harness.tokenStore.token(forServer: harness.baseURL) == "ldt_sample_3f9c2b7a")
    }

    @Test func registrationSendsThePlatformAndAppVersion() async throws {
        let harness = try makeHarness(token: nil) { request in
            if request.path == "/api/v1/devices" {
                return StubURLProtocol.Response(
                    statusCode: 201, body: try SampleFixtures.data(named: "device-registration"))
            }
            return StubURLProtocol.Response(body: try SampleFixtures.data(named: "savings"))
        }
        _ = try await harness.api.savings()

        let body = try #require(harness.requests.first { $0.path == "/api/v1/devices" }?.body)
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["platform"] as? String == "ios")
        #expect(json["appVersion"] as? String == "9.9.9")
    }

    @Test func registersAgainWhenTheServerForgetsTheToken() async throws {
        let harness = try makeHarness(token: "ldt_stale") { request in
            if request.path == "/api/v1/devices" {
                return StubURLProtocol.Response(
                    statusCode: 201, body: try SampleFixtures.data(named: "device-registration"))
            }
            if request.headers["Authorization"] == "Bearer ldt_stale" {
                return .json(
                    "{\"error\":{\"code\":\"unauthorized\",\"message\":\"Unknown device.\"}}", statusCode: 401)
            }
            return StubURLProtocol.Response(body: try SampleFixtures.data(named: "cards"))
        }

        let cards = try await harness.api.cards()
        #expect(cards.count == 3)
        #expect(harness.requests.map(\.path) == ["/api/v1/cards", "/api/v1/devices", "/api/v1/cards"])
        #expect(harness.tokenStore.token(forServer: harness.baseURL) == "ldt_sample_3f9c2b7a")
    }

    @Test func givesUpAfterOneRetryWhenStillUnauthorized() async throws {
        let harness = try makeHarness(token: "ldt_stale") { request in
            if request.path == "/api/v1/devices" {
                return StubURLProtocol.Response(
                    statusCode: 201, body: try SampleFixtures.data(named: "device-registration"))
            }
            return .json("{\"error\":{\"code\":\"unauthorized\",\"message\":\"Unknown device.\"}}", statusCode: 401)
        }

        await #expect(throws: APIError.unauthorized) {
            try await harness.api.cards()
        }
        #expect(harness.requests.count == 3)
    }

    // MARK: - Nearby promotions

    @Test func triggeringANearbyPromotionPostsOnlyItsIDAndReadsEitherAnswer() async throws {
        let harness = try makeHarness { request in
            switch request.path {
            case "/api/v1/nearby-promotions/cmp_show/trigger":
                return .json(
                    """
                    {"message":{"id":"msg_near","cardId":"crd_1","businessId":"biz_1","businessName":"Test Café",
                     "kind":"marketing","body":"Free cookie with any drink.","sentAt":"2026-11-28T08:15:00.000Z",
                     "offer":null,"shownAsNearbyAlert":true},"reason":null}
                    """)
            case "/api/v1/nearby-promotions/cmp_quiet/trigger":
                return .json(#"{"message":null,"reason":"quiet_hours"}"#)
            default:
                return .json(
                    #"{"error":{"code":"not_found","message":"That promotion doesn't exist."}}"#, statusCode: 404)
            }
        }

        let shown = try await harness.api.triggerNearbyPromotion(id: "cmp_show")
        #expect(shown.message?.id == "msg_near")
        #expect(shown.message?.shownAsNearbyAlert == true)
        let quiet = try await harness.api.triggerNearbyPromotion(id: "cmp_quiet")
        #expect(quiet.message == nil)
        #expect(quiet.reason == "quiet_hours")
        await #expect(throws: APIError.notFound("That promotion doesn't exist.")) {
            try await harness.api.triggerNearbyPromotion(id: "cmp_gone")
        }

        let request = try #require(harness.requests.first)
        #expect(request.method == "POST")
        #expect(request.url.query() == nil)
        #expect(request.body == nil || request.body?.isEmpty == true)
        #expect(request.headers["Authorization"] == "Bearer ldt_existing")
    }

    // MARK: - Errors

    @Test func mapsTheErrorEnvelope() async throws {
        let harness = try makeHarness { _ in
            StubURLProtocol.Response(statusCode: 404, body: try SampleFixtures.data(named: "error"))
        }
        await #expect(throws: APIError.notFound("That business doesn't exist.")) {
            try await harness.api.business(id: "biz_missing", near: nil)
        }
    }

    @Test func reportsMissingWalletSigning() async throws {
        let harness = try makeHarness { _ in
            .json(
                "{\"error\":{\"code\":\"wallet_passes_unavailable\",\"message\":\"Pass signing isn't configured.\"}}",
                statusCode: 404)
        }
        await #expect(throws: APIError.walletPassesUnavailable) {
            try await harness.api.pass(cardID: "crd_1")
        }
    }

    @Test func connectionFailuresAreUnreachable() async throws {
        let harness = try makeHarness { _ in
            throw URLError(.cannotConnectToHost)
        }
        do {
            _ = try await harness.api.health()
            Issue.record("Expected the request to fail.")
        } catch let error as APIError {
            #expect(error.isUnreachable)
        }
    }

    @Test func unreadableResponsesAreDecodingErrors() async throws {
        let harness = try makeHarness { _ in
            .json("{\"cards\":\"not an array\"}")
        }
        do {
            _ = try await harness.api.cards()
            Issue.record("Expected decoding to fail.")
        } catch let error as APIError {
            guard case .decoding = error else {
                Issue.record("Expected a decoding error, got \(error).")
                return
            }
        }
    }
}
