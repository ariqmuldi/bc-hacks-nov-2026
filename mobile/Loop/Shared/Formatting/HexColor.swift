import Foundation

/// An sRGB color parsed from the API's `#RRGGBB` strings, with the math needed to keep text readable.
struct HexColor: Equatable, Sendable {
    /// Channel values from 0 to 1.
    let red: Double
    let green: Double
    let blue: Double

    /// Returns `nil` unless the text is exactly `#RRGGBB` (the `#` is optional).
    init?(hex: String) {
        var text = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.hasPrefix("#") {
            text.removeFirst()
        }
        guard text.count == 6, let value = UInt32(text, radix: 16) else { return nil }
        red = Double((value >> 16) & 0xFF) / 255
        green = Double((value >> 8) & 0xFF) / 255
        blue = Double(value & 0xFF) / 255
    }

    /// WCAG relative luminance, from 0 (black) to 1 (white).
    var relativeLuminance: Double {
        func linear(_ channel: Double) -> Double {
            channel <= 0.03928 ? channel / 12.92 : pow((channel + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }

    /// WCAG contrast ratio against another color, from 1 (identical) to 21 (black on white).
    func contrastRatio(with other: HexColor) -> Double {
        let lighter = max(relativeLuminance, other.relativeLuminance)
        let darker = min(relativeLuminance, other.relativeLuminance)
        return (lighter + 0.05) / (darker + 0.05)
    }

    /// Whether black content is easier to read than white on top of this color.
    var prefersDarkContent: Bool {
        relativeLuminance > 0.179
    }
}
