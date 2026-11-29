import Foundation
import Testing

@testable import Loop

struct APIRequestBuilderTests {
    private let builder = APIRequestBuilder(baseURL: URL(string: "http://localhost:3000") ?? URL(filePath: "/"))

    private func json(_ request: URLRequest) throws -> [String: Any] {
        let body = try #require(request.httpBody)
        return try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
    }

    @Test func healthNeedsNoToken() throws {
        let request = try builder.request(for: .health, deviceToken: "ldt_abc")
        #expect(request.url?.absoluteString == "http://localhost:3000/api/v1/health")
        #expect(request.httpMethod == "GET")
        #expect(request.value(forHTTPHeaderField: "Authorization") == nil)
        #expect(request.value(forHTTPHeaderField: "Accept") == "application/json")
    }

    @Test func authenticatedRequestsCarryTheBearerToken() throws {
        let request = try builder.request(for: .cards, deviceToken: "ldt_abc")
        #expect(request.url?.absoluteString == "http://localhost:3000/api/v1/cards")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer ldt_abc")
    }

    @Test func registerDeviceSendsAnExplicitNullPushToken() throws {
        let request = try builder.request(
            for: .registerDevice(appVersion: "0.1.0", pushToken: nil), deviceToken: nil)
        #expect(request.httpMethod == "POST")
        #expect(request.url?.path() == "/api/v1/devices")
        #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/json")

        let body = try json(request)
        #expect(body["platform"] as? String == "ios")
        #expect(body["appVersion"] as? String == "0.1.0")
        #expect(body["pushToken"] is NSNull)
    }

    @Test func updatePushTokenPatchesTheDevice() throws {
        let request = try builder.request(for: .updatePushToken("a1b2c3"), deviceToken: "ldt_abc")
        #expect(request.httpMethod == "PATCH")
        #expect(request.url?.path() == "/api/v1/devices/me")
        #expect(try json(request)["pushToken"] as? String == "a1b2c3")

        let cleared = try builder.request(for: .updatePushToken(nil), deviceToken: "ldt_abc")
        #expect(try json(cleared)["pushToken"] is NSNull)
    }

    @Test func businessesAddsOnlyTheFiltersThatAreSet() throws {
        let plain = try builder.request(
            for: .businesses(near: nil, category: nil, query: nil), deviceToken: "t")
        #expect(plain.url?.absoluteString == "http://localhost:3000/api/v1/businesses")

        let filtered = try builder.request(
            for: .businesses(
                near: Coordinate(latitude: 49.2664, longitude: -123.25), category: .bubbleTea, query: "milk tea"),
            deviceToken: "t")
        let components = try #require(filtered.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) })
        let items = Dictionary(
            (components.queryItems ?? []).map { ($0.name, $0.value ?? "") }, uniquingKeysWith: { first, _ in first })
        #expect(items == ["lat": "49.2664", "lng": "-123.25", "category": "bubble_tea", "q": "milk tea"])
    }

    @Test func idsAreEscapedInsideThePath() throws {
        let request = try builder.request(for: .business(id: "biz/odd id", near: nil), deviceToken: "t")
        #expect(request.url?.absoluteString == "http://localhost:3000/api/v1/businesses/biz%2Fodd%20id")
    }

    @Test func joinPostsTheConsentChoice() throws {
        let request = try builder.request(
            for: .join(businessID: "biz_1", marketingOptIn: false), deviceToken: "t")
        #expect(request.httpMethod == "POST")
        #expect(request.url?.path() == "/api/v1/businesses/biz_1/join")
        #expect(try json(request)["marketingOptIn"] as? Bool == false)
    }

    @Test func cardEndpointsUseTheRightMethods() throws {
        let detail = try builder.request(for: .card(id: "crd_1"), deviceToken: "t")
        #expect(detail.httpMethod == "GET")
        #expect(detail.url?.path() == "/api/v1/cards/crd_1")

        let optOut = try builder.request(for: .setMarketingOptIn(cardID: "crd_1", isOptedIn: false), deviceToken: "t")
        #expect(optOut.httpMethod == "PATCH")
        #expect(optOut.url?.path() == "/api/v1/cards/crd_1")
        #expect(try json(optOut)["marketingOptIn"] as? Bool == false)

        let leave = try builder.request(for: .leave(cardID: "crd_1"), deviceToken: "t")
        #expect(leave.httpMethod == "DELETE")
        #expect(leave.httpBody == nil)
    }

    @Test func passAsksForThePassContentType() throws {
        let request = try builder.request(for: .pass(cardID: "crd_1"), deviceToken: "t")
        #expect(request.url?.path() == "/api/v1/cards/crd_1/pass")
        #expect(request.value(forHTTPHeaderField: "Accept") == "application/vnd.apple.pkpass")
    }

    @Test func messagesSendsSinceAsAnISODate() throws {
        let since = try #require(LoopJSON.parseDate("2026-11-28T08:15:00.000Z"))
        let request = try builder.request(for: .messages(since: since), deviceToken: "t")
        let components = try #require(request.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) })
        #expect(components.queryItems == [URLQueryItem(name: "since", value: "2026-11-28T08:15:00.000Z")])

        let all = try builder.request(for: .messages(since: nil), deviceToken: "t")
        #expect(all.url?.absoluteString == "http://localhost:3000/api/v1/messages")
    }

    @Test func tapPostsTheLink() throws {
        let link = try #require(URL(string: "https://loop.example/t/k_8dj2?k=Zx81"))
        let request = try builder.request(for: .tap(url: link), deviceToken: "t")
        #expect(request.httpMethod == "POST")
        #expect(request.url?.path() == "/api/v1/taps")
        #expect(try json(request)["url"] as? String == "https://loop.example/t/k_8dj2?k=Zx81")
    }

    @Test func completingATapPostsTheSessionAndTheChoice() throws {
        let request = try builder.request(for: .completeTap(session: "ts_3kQ", action: .redeem), deviceToken: "t")
        #expect(request.httpMethod == "POST")
        #expect(request.url?.path() == "/api/v1/taps/complete")
        #expect(try json(request)["tapSession"] as? String == "ts_3kQ")
        #expect(try json(request)["action"] as? String == "redeem")

        let stamp = try builder.request(for: .completeTap(session: "ts_3kQ", action: .stamp), deviceToken: "t")
        #expect(try json(stamp)["action"] as? String == "stamp")
    }

    @Test func triggeringANearbyPromotionSendsOnlyItsID() throws {
        let request = try builder.request(for: .triggerNearbyPromotion(id: "cmp_01/x y"), deviceToken: "t")
        #expect(request.httpMethod == "POST")
        #expect(
            request.url?.absoluteString == "http://localhost:3000/api/v1/nearby-promotions/cmp_01%2Fx%20y/trigger")
        #expect(request.url?.query() == nil)
        #expect(request.httpBody == nil)
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer t")
    }

    @Test func aBaseAddressWithAPathKeepsItsPrefix() throws {
        let base = try #require(URL(string: "https://example.com/loop/"))
        let request = try APIRequestBuilder(baseURL: base).request(for: .savings, deviceToken: "t")
        #expect(request.url?.absoluteString == "https://example.com/loop/api/v1/savings")
    }
}
