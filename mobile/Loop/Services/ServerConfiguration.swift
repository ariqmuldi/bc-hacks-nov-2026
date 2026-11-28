import Foundation

/// The one place that knows which Loop server the app talks to.
struct ServerConfiguration: Sendable, Equatable {
    /// Info.plist key set from `project.yml`.
    static let infoPlistKey = "LoopAPIBaseURL"
    /// Used only if the Info.plist key is missing or malformed.
    private static let fallbackAddress = "http://localhost:3000"

    let baseURL: URL
    /// `true` when the address was typed into Settings instead of coming from the build.
    let isOverride: Bool

    /// The server to use: the override from Settings when it's valid, otherwise the build default.
    static func resolve(override: String?, bundle: Bundle = .main) -> ServerConfiguration {
        if let override, let url = normalizedURL(from: override) {
            return ServerConfiguration(baseURL: url, isOverride: true)
        }
        return ServerConfiguration(baseURL: defaultBaseURL(bundle: bundle), isOverride: false)
    }

    static func defaultBaseURL(bundle: Bundle = .main) -> URL {
        let configured = bundle.object(forInfoDictionaryKey: infoPlistKey) as? String
        if let configured, let url = normalizedURL(from: configured) {
            return url
        }
        // The fallback is a constant that always parses; the empty file URL only satisfies the compiler.
        return normalizedURL(from: fallbackAddress) ?? URL(filePath: "/")
    }

    /// Cleans up an address someone typed: adds a scheme, and drops trailing slashes and `/api/v1`.
    /// Returns `nil` when the text can't be a server address.
    static func normalizedURL(from text: String) -> URL? {
        var address = text.trimmingCharacters(in: .whitespacesAndNewlines)
        // Foundation would percent-encode a space into the host, so reject it up front.
        guard !address.isEmpty, !address.contains(where: \.isWhitespace) else { return nil }
        if !address.contains("://") {
            address = "http://" + address
        }
        while address.hasSuffix("/") {
            address.removeLast()
        }
        if address.lowercased().hasSuffix(APIRequestBuilder.apiPathPrefix) {
            address.removeLast(APIRequestBuilder.apiPathPrefix.count)
        }
        guard
            let components = URLComponents(string: address),
            let scheme = components.scheme?.lowercased(),
            scheme == "http" || scheme == "https",
            let host = components.host,
            !host.isEmpty
        else {
            return nil
        }
        return components.url
    }
}
