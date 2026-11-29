import Foundation

/// A business's card design. Colors are `#RRGGBB` strings; see `Brand+Colors.swift` for SwiftUI colors.
struct Brand: Codable, Sendable, Hashable {
    let backgroundColor: String
    let foregroundColor: String
    let labelColor: String
    let accentColor: String
    let stampIcon: StampIcon
    /// A 1–3 character monogram to draw when there is no logo image.
    let logoText: String
    let logoURLString: String?
    let heroImageURLString: String?

    var logoURL: URL? { logoURLString.flatMap { URL(string: $0) } }
    var heroImageURL: URL? { heroImageURLString.flatMap { URL(string: $0) } }

    private enum CodingKeys: String, CodingKey {
        case backgroundColor
        case foregroundColor
        case labelColor
        case accentColor
        case stampIcon
        case logoText
        case logoURLString = "logoUrl"
        case heroImageURLString = "heroImageUrl"
    }
}
