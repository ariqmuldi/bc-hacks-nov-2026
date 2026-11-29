import Foundation
import Testing

@testable import Loop

struct APIErrorTests {
    private func body(code: String, message: String) -> Data {
        Data("{\"error\":{\"code\":\"\(code)\",\"message\":\"\(message)\"}}".utf8)
    }

    @Test(arguments: [
        (400, "invalid_request", APIError.invalidRequest("Nope.")),
        (401, "unauthorized", APIError.unauthorized),
        (403, "forbidden", APIError.forbidden("Nope.")),
        (404, "not_found", APIError.notFound("Nope.")),
        (404, "wallet_passes_unavailable", APIError.walletPassesUnavailable),
        (409, "conflict", APIError.conflict("Nope.")),
        (429, "rate_limited", APIError.rateLimited("Nope.")),
        (500, "server_error", APIError.server("Nope.")),
    ])
    func contractErrorsMapToDomainErrors(statusCode: Int, code: String, expected: APIError) {
        #expect(APIError(statusCode: statusCode, body: body(code: code, message: "Nope.")) == expected)
    }

    @Test func theErrorCodeWinsOverTheStatus() {
        // A proxy might rewrite the status; the code in the body is what the server meant.
        #expect(APIError(statusCode: 400, body: body(code: "not_found", message: "Gone.")) == .notFound("Gone."))
    }

    @Test func responsesWithoutAnEnvelopeFallBackToTheStatus() {
        let html = Data("<html>Not found</html>".utf8)
        #expect(APIError(statusCode: 404, body: html) == .notFound("We couldn't find that."))
        #expect(APIError(statusCode: 401, body: Data()) == .unauthorized)
        #expect(APIError(statusCode: 503, body: html) == .server("Something went wrong on the server (503)."))
    }

    @Test func onlyConnectivityFailuresCountAsUnreachable() {
        #expect(APIError.unreachable("offline").isUnreachable)
        #expect(!APIError.offline.isUnreachable)
        #expect(!APIError.server("boom").isUnreachable)
        #expect(!APIError.notFound("gone").isUnreachable)
    }

    @Test func everyErrorHasAMessageForTheUser() {
        let errors: [APIError] = [
            .unreachable("x"), .offline, .unauthorized, .forbidden("Forbidden."), .notFound("Missing."),
            .walletPassesUnavailable, .conflict("Conflict."), .rateLimited("Slow down."),
            .invalidRequest("Invalid."), .server("Server."), .decoding("x"),
        ]
        for error in errors {
            #expect(error.localizedDescription.isEmpty == false)
        }
        #expect(APIError.notFound("Missing.").localizedDescription == "Missing.")
    }
}
