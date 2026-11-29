import Foundation

/// A link that opens something inside the app.
///
/// - `loop://tap?url=<encoded tap link>` hands an NFC or counter-QR link to the app.
/// - `loop://business/<id>` opens a business page.
/// - `loop://card/<id>` opens one of the user's cards.
/// - `loop://discover`, `loop://map` and `loop://friends` switch tabs.
/// - `loop://cards`, `loop://savings` and `loop://inbox` open those pages on Discover.
/// - `https://<server>/t/<key>…` is a tap link opened directly (a universal link).
enum DeepLink: Equatable, Sendable {
    case tap(URL)
    case business(id: String)
    case card(id: String)
    case tab(AppTab)
    case page(AppPage)

    static let scheme = "loop"

    init?(url: URL) {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }

        switch components.scheme?.lowercased() {
        case Self.scheme:
            let identifier = components.path.split(separator: "/").first.map(String.init)
            switch components.host?.lowercased() {
            case "tap":
                let value = components.queryItems?.first { $0.name == "url" }?.value
                guard let value, let tapURL = URL(string: value), Self.isTapLink(tapURL) else { return nil }
                self = .tap(tapURL)
            case "business":
                guard let identifier else { return nil }
                self = .business(id: identifier)
            case "card":
                guard let identifier else { return nil }
                self = .card(id: identifier)
            case let host?:
                if let tab = AppTab(rawValue: host) {
                    self = .tab(tab)
                } else if let page = AppPage(rawValue: host) {
                    self = .page(page)
                } else {
                    return nil
                }
            case nil:
                return nil
            }
        case "http", "https":
            guard Self.isTapLink(url) else { return nil }
            self = .tap(url)
        default:
            return nil
        }
    }

    /// The `loop://` URL for this link, used in notification payloads.
    var url: URL? {
        var components = URLComponents()
        components.scheme = Self.scheme
        switch self {
        case .tap(let tapURL):
            components.host = "tap"
            components.queryItems = [URLQueryItem(name: "url", value: tapURL.absoluteString)]
        case .business(let id):
            components.host = "business"
            components.path = "/\(id)"
        case .card(let id):
            components.host = "card"
            components.path = "/\(id)"
        case .tab(let tab):
            components.host = tab.rawValue
        case .page(let page):
            components.host = page.rawValue
        }
        return components.url
    }

    /// The tap link inside text read from a QR code: either the web link itself or one wrapped in `loop://tap`.
    static func tapURL(fromScannedText text: String) -> URL? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed), case .tap(let tapURL)? = DeepLink(url: url) else { return nil }
        return tapURL
    }

    /// Tap links are web links whose path starts with `/t/<key>`.
    static func isTapLink(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https", url.host() != nil else {
            return false
        }
        let parts = url.pathComponents.filter { $0 != "/" }
        return parts.count >= 2 && parts[0] == "t" && !parts[1].isEmpty
    }
}
