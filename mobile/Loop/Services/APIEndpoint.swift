import Foundation

/// One request in the Loop API, described without a base URL. See docs/api.md.
struct APIEndpoint: Sendable, Equatable {
    enum Method: String, Sendable {
        case get = "GET"
        case post = "POST"
        case patch = "PATCH"
        case delete = "DELETE"
    }

    var method: Method
    /// Path relative to `/api/v1`, starting with a slash. Path components are already percent-encoded.
    var path: String
    var queryItems: [URLQueryItem] = []
    var body: Data?
    var requiresAuthentication = true
    var accept = "application/json"
}

// MARK: - Endpoints

extension APIEndpoint {
    static let passContentType = "application/vnd.apple.pkpass"

    static var health: APIEndpoint {
        APIEndpoint(method: .get, path: "/health", requiresAuthentication: false)
    }

    static func registerDevice(appVersion: String, pushToken: String?) throws -> APIEndpoint {
        let body = RegisterDeviceBody(platform: "ios", appVersion: appVersion, pushToken: pushToken)
        return APIEndpoint(
            method: .post, path: "/devices", body: try encode(body), requiresAuthentication: false)
    }

    static func updatePushToken(_ pushToken: String?) throws -> APIEndpoint {
        APIEndpoint(method: .patch, path: "/devices/me", body: try encode(PushTokenBody(pushToken: pushToken)))
    }

    static func businesses(
        near coordinate: Coordinate?, category: BusinessCategory?, query: String?
    ) -> APIEndpoint {
        var items = locationItems(for: coordinate)
        if let category {
            items.append(URLQueryItem(name: "category", value: category.rawValue))
        }
        if let query, !query.isEmpty {
            items.append(URLQueryItem(name: "q", value: query))
        }
        return APIEndpoint(method: .get, path: "/businesses", queryItems: items)
    }

    static func business(id: String, near coordinate: Coordinate?) -> APIEndpoint {
        APIEndpoint(
            method: .get, path: "/businesses/\(encodedPathComponent(id))", queryItems: locationItems(for: coordinate))
    }

    static func join(businessID: String, marketingOptIn: Bool) throws -> APIEndpoint {
        APIEndpoint(
            method: .post,
            path: "/businesses/\(encodedPathComponent(businessID))/join",
            body: try encode(MarketingOptInBody(marketingOptIn: marketingOptIn)))
    }

    static var cards: APIEndpoint {
        APIEndpoint(method: .get, path: "/cards")
    }

    static func card(id: String) -> APIEndpoint {
        APIEndpoint(method: .get, path: "/cards/\(encodedPathComponent(id))")
    }

    static func setMarketingOptIn(cardID: String, isOptedIn: Bool) throws -> APIEndpoint {
        APIEndpoint(
            method: .patch,
            path: "/cards/\(encodedPathComponent(cardID))",
            body: try encode(MarketingOptInBody(marketingOptIn: isOptedIn)))
    }

    static func leave(cardID: String) -> APIEndpoint {
        APIEndpoint(method: .delete, path: "/cards/\(encodedPathComponent(cardID))")
    }

    static func pass(cardID: String) -> APIEndpoint {
        APIEndpoint(method: .get, path: "/cards/\(encodedPathComponent(cardID))/pass", accept: passContentType)
    }

    static func messages(since date: Date?) -> APIEndpoint {
        let items = date.map { [URLQueryItem(name: "since", value: LoopJSON.formatDate($0))] } ?? []
        return APIEndpoint(method: .get, path: "/messages", queryItems: items)
    }

    static var savings: APIEndpoint {
        APIEndpoint(method: .get, path: "/savings")
    }

    static func tap(url: URL) throws -> APIEndpoint {
        APIEndpoint(method: .post, path: "/taps", body: try encode(TapBody(url: url.absoluteString)))
    }

    static func completeTap(session: String, action: TapResult.Completion) throws -> APIEndpoint {
        APIEndpoint(
            method: .post, path: "/taps/complete",
            body: try encode(CompleteTapBody(tapSession: session, action: action)))
    }

    /// Carries no body: the server learns which promotion fired, not where the user is.
    static func triggerNearbyPromotion(id: String) -> APIEndpoint {
        APIEndpoint(method: .post, path: "/nearby-promotions/\(encodedPathComponent(id))/trigger")
    }
}

// MARK: - Helpers

extension APIEndpoint {
    private static func locationItems(for coordinate: Coordinate?) -> [URLQueryItem] {
        guard let coordinate else { return [] }
        return [
            URLQueryItem(name: "lat", value: String(coordinate.latitude)),
            URLQueryItem(name: "lng", value: String(coordinate.longitude)),
        ]
    }

    /// IDs are opaque, so escape everything that isn't safe inside a single path component.
    private static func encodedPathComponent(_ value: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    private static func encode(_ body: some Encodable) throws -> Data {
        do {
            return try LoopJSON.makeEncoder().encode(body)
        } catch {
            throw APIError.invalidRequest("The request couldn't be prepared.")
        }
    }
}

// MARK: - Request bodies

private struct RegisterDeviceBody: Encodable {
    let platform: String
    let appVersion: String
    let pushToken: String?

    private enum CodingKeys: String, CodingKey {
        case platform
        case appVersion
        case pushToken
    }

    /// The contract wants an explicit `null`, so don't let the synthesized encoder drop the key.
    func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(platform, forKey: .platform)
        try container.encode(appVersion, forKey: .appVersion)
        try container.encode(pushToken, forKey: .pushToken)
    }
}

private struct PushTokenBody: Encodable {
    let pushToken: String?

    private enum CodingKeys: String, CodingKey {
        case pushToken
    }

    func encode(to encoder: any Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(pushToken, forKey: .pushToken)
    }
}

private struct MarketingOptInBody: Encodable {
    let marketingOptIn: Bool
}

private struct TapBody: Encodable {
    let url: String
}

private struct CompleteTapBody: Encodable {
    let tapSession: String
    let action: TapResult.Completion
}
