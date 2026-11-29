import Foundation

/// Talks to a real Loop server with `URLSession`.
actor LiveLoopAPI: LoopAPI {
    private let builder: APIRequestBuilder
    private let session: URLSession
    private let tokenStore: any DeviceTokenStore
    private let appVersion: String
    private let decoder = LoopJSON.makeDecoder()
    /// Shared by every request that arrives while the device is still registering.
    private var registration: Task<String, any Error>?

    init(
        baseURL: URL,
        tokenStore: any DeviceTokenStore,
        appVersion: String,
        session: URLSession = LiveLoopAPI.makeSession()
    ) {
        self.builder = APIRequestBuilder(baseURL: baseURL)
        self.tokenStore = tokenStore
        self.appVersion = appVersion
        self.session = session
    }

    /// A session that fails fast, so an unreachable server turns into the offline state quickly.
    static func makeSession() -> URLSession {
        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 8
        configuration.timeoutIntervalForResource = 20
        configuration.waitsForConnectivity = false
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }

    // MARK: - LoopAPI

    func health() async throws -> HealthStatus {
        try await send(.health)
    }

    func businesses(
        near coordinate: Coordinate?, category: BusinessCategory?, query: String?
    ) async throws -> [BusinessSummary] {
        let response: APIResponse.Businesses = try await send(
            .businesses(near: coordinate, category: category, query: query))
        return response.businesses
    }

    func business(id: String, near coordinate: Coordinate?) async throws -> BusinessDetail {
        let response: APIResponse.Business = try await send(.business(id: id, near: coordinate))
        return response.business
    }

    func join(businessID: String, marketingOptIn: Bool) async throws -> LoyaltyCard {
        let response: APIResponse.Card = try await send(.join(businessID: businessID, marketingOptIn: marketingOptIn))
        return response.card
    }

    func cards() async throws -> [LoyaltyCard] {
        let response: APIResponse.Cards = try await send(.cards)
        return response.cards
    }

    func cardDetail(id: String) async throws -> CardDetail {
        try await send(.card(id: id))
    }

    func setMarketingOptIn(cardID: String, isOptedIn: Bool) async throws -> LoyaltyCard {
        let response: APIResponse.Card = try await send(.setMarketingOptIn(cardID: cardID, isOptedIn: isOptedIn))
        return response.card
    }

    func leave(cardID: String) async throws {
        _ = try await data(for: .leave(cardID: cardID))
    }

    func pass(cardID: String) async throws -> Data {
        try await data(for: .pass(cardID: cardID))
    }

    func messages(since date: Date?) async throws -> [LoopMessage] {
        let response: APIResponse.Messages = try await send(.messages(since: date))
        return response.messages
    }

    func savings() async throws -> Savings {
        let response: APIResponse.SavingsSummary = try await send(.savings)
        return response.savings
    }

    func submitTap(url: URL) async throws -> TapResult {
        let response: APIResponse.Tap = try await send(.tap(url: url))
        return response.result
    }

    func completeTap(session: String, action: TapResult.Completion) async throws -> TapResult {
        let response: APIResponse.Tap = try await send(.completeTap(session: session, action: action))
        return response.result
    }

    func updatePushToken(_ pushToken: String?) async throws {
        _ = try await data(for: .updatePushToken(pushToken))
    }

    func triggerNearbyPromotion(id: String) async throws -> NearbyPromotionTrigger {
        try await send(.triggerNearbyPromotion(id: id))
    }

    // MARK: - Requests

    private func send<Response: Decodable>(_ endpoint: APIEndpoint) async throws -> Response {
        let data = try await data(for: endpoint)
        do {
            return try decoder.decode(Response.self, from: data)
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    /// Sends a request and returns the body of a 2xx response. A `401` registers the device again
    /// and retries once, which covers a token the server no longer knows.
    private func data(for endpoint: APIEndpoint, canReauthenticate: Bool = true) async throws -> Data {
        let token = endpoint.requiresAuthentication ? try await deviceToken() : nil
        let request = try builder.request(for: endpoint, deviceToken: token)
        let (data, response) = try await perform(request)

        guard let http = response as? HTTPURLResponse else {
            throw APIError.server("The server sent a response the app couldn't read.")
        }
        if http.statusCode == 401, endpoint.requiresAuthentication, canReauthenticate {
            tokenStore.setToken(nil, forServer: builder.baseURL)
            return try await self.data(for: endpoint, canReauthenticate: false)
        }
        guard (200..<300).contains(http.statusCode) else {
            throw APIError(statusCode: http.statusCode, body: data)
        }
        return data
    }

    private func perform(_ request: URLRequest) async throws -> (Data, URLResponse) {
        do {
            return try await session.data(for: request)
        } catch let error as URLError where error.code == .cancelled {
            throw CancellationError()
        } catch let error as URLError {
            throw APIError.unreachable(error.localizedDescription)
        }
    }

    // MARK: - Device registration

    private func deviceToken() async throws -> String {
        if let token = tokenStore.token(forServer: builder.baseURL) {
            return token
        }
        if let registration {
            return try await registration.value
        }
        let task = Task { try await register() }
        registration = task
        defer { registration = nil }
        return try await task.value
    }

    private func register() async throws -> String {
        let endpoint = try APIEndpoint.registerDevice(appVersion: appVersion, pushToken: nil)
        let request = try builder.request(for: endpoint, deviceToken: nil)
        let (data, response) = try await perform(request)

        guard let http = response as? HTTPURLResponse else {
            throw APIError.server("The server sent a response the app couldn't read.")
        }
        guard (200..<300).contains(http.statusCode) else {
            throw APIError(statusCode: http.statusCode, body: data)
        }
        do {
            let registered = try decoder.decode(APIResponse.DeviceRegistration.self, from: data)
            tokenStore.setToken(registered.deviceToken, forServer: builder.baseURL)
            return registered.deviceToken
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }
}
