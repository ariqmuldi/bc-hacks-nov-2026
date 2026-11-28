import SwiftUI

extension Color {
    /// Creates a color from the API's `#RRGGBB` format. Returns `nil` for anything else.
    init?(hex: String) {
        guard let parsed = HexColor(hex: hex) else { return nil }
        self.init(.sRGB, red: parsed.red, green: parsed.green, blue: parsed.blue)
    }
}
