import Foundation

/// Everything that can go wrong when talking to the Loop API.
enum APIError: Error, Equatable, Sendable {
    /// The server couldn't be reached at all.
    case unreachable(String)
    /// The app is showing saved data and this action needs a connection.
    case offline
    case unauthorized
    case forbidden(String)
    case notFound(String)
    /// Pass signing isn't configured on the server, so the card lives in the app only.
    case walletPassesUnavailable
    case conflict(String)
    case rateLimited(String)
    case invalidRequest(String)
    case server(String)
    /// The server answered with something the app couldn't read.
    case decoding(String)

    var isUnreachable: Bool {
        if case .unreachable = self { true } else { false }
    }

    /// Builds the error for a non-2xx response, using the contract's error envelope when present.
    init(statusCode: Int, body: Data) {
        let envelope = try? JSONDecoder().decode(ErrorEnvelope.self, from: body)
        let code = envelope?.error.code
        let message = envelope?.error.message

        switch (code, statusCode) {
        case ("wallet_passes_unavailable", _):
            self = .walletPassesUnavailable
        case ("unauthorized", _), (_, 401):
            self = .unauthorized
        case ("forbidden", _), (_, 403):
            self = .forbidden(message ?? "You don't have access to that.")
        case ("not_found", _), (_, 404):
            self = .notFound(message ?? "We couldn't find that.")
        case ("conflict", _), (_, 409):
            self = .conflict(message ?? "That can't be done right now.")
        case ("rate_limited", _), (_, 429):
            self = .rateLimited(message ?? "Too many requests. Try again in a moment.")
        case ("invalid_request", _), (_, 400):
            self = .invalidRequest(message ?? "The request wasn't valid.")
        default:
            self = .server(message ?? "Something went wrong on the server (\(statusCode)).")
        }
    }

    private struct ErrorEnvelope: Decodable {
        struct Detail: Decodable {
            let code: String
            let message: String
        }

        let error: Detail
    }
}

extension APIError: LocalizedError {
    var errorDescription: String? {
        switch self {
        case .unreachable:
            "The Loop server can't be reached right now."
        case .offline:
            "You're offline. This needs a connection to the Loop server."
        case .unauthorized:
            "This device isn't recognized by the server. Try again."
        case .walletPassesUnavailable:
            "Apple Wallet passes aren't available from this server."
        case .forbidden(let message), .notFound(let message), .conflict(let message),
            .rateLimited(let message), .invalidRequest(let message), .server(let message):
            message
        case .decoding:
            "The server sent a response this version of the app can't read."
        }
    }
}
