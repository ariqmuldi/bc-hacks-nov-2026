import SwiftUI

extension Brand {
    /// The card's background. Falls back to a dark neutral if the server sends a malformed color.
    var background: Color {
        Color(hex: backgroundColor) ?? Color(red: 0.13, green: 0.14, blue: 0.16)
    }

    /// The color for primary text on the card.
    var foreground: Color {
        Color(hex: foregroundColor) ?? .white
    }

    /// The color for small labels on the card.
    var label: Color {
        Color(hex: labelColor) ?? foreground.opacity(0.7)
    }

    /// The highlight color, used for filled stamps and badges.
    var accent: Color {
        Color(hex: accentColor) ?? foreground
    }

    /// A readable color for an icon or text drawn on top of the accent color.
    var onAccent: Color {
        guard let accent = HexColor(hex: accentColor) else { return background }
        if let background = HexColor(hex: backgroundColor), background.contrastRatio(with: accent) >= 3 {
            return self.background
        }
        return accent.prefersDarkContent ? .black : .white
    }

    /// Whether the card background is light, which decides how overlays are drawn on it.
    var hasLightBackground: Bool {
        HexColor(hex: backgroundColor)?.prefersDarkContent ?? false
    }
}
