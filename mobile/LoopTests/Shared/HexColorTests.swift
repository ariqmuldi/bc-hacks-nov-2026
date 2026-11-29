import Foundation
import Testing

@testable import Loop

struct HexColorTests {
    @Test func parsesSixDigitColorsWithOrWithoutAHash() throws {
        let green = try #require(HexColor(hex: "#1F3A2E"))
        #expect(abs(green.red - 31.0 / 255) < 0.0001)
        #expect(abs(green.green - 58.0 / 255) < 0.0001)
        #expect(abs(green.blue - 46.0 / 255) < 0.0001)
        #expect(HexColor(hex: "1f3a2e") == green)
        #expect(HexColor(hex: "  #1F3A2E ") == green)
    }

    @Test(arguments: ["", "#", "#FFF", "#12345", "#1234567", "#GGGGGG", "red"])
    func rejectsAnythingElse(text: String) {
        #expect(HexColor(hex: text) == nil)
    }

    @Test func measuresLuminanceAndContrast() throws {
        let white = try #require(HexColor(hex: "#FFFFFF"))
        let black = try #require(HexColor(hex: "#000000"))
        #expect(abs(white.relativeLuminance - 1) < 0.0001)
        #expect(black.relativeLuminance == 0)
        #expect(abs(white.contrastRatio(with: black) - 21) < 0.001)
        #expect(abs(black.contrastRatio(with: white) - 21) < 0.001)
        #expect(white.contrastRatio(with: white) == 1)
    }

    @Test func picksReadableContentForTheBackground() throws {
        #expect(try #require(HexColor(hex: "#FFD166")).prefersDarkContent)
        #expect(try #require(HexColor(hex: "#F4E9DC")).prefersDarkContent)
        #expect(try #require(HexColor(hex: "#1F3A2E")).prefersDarkContent == false)
        #expect(try #require(HexColor(hex: "#151515")).prefersDarkContent == false)
    }

    @Test func theAccentColorMeetsContrastGuidelinesOnBothSchemes() throws {
        // Light and dark variants of the app's accent color, from the asset catalog.
        let lightAccent = try #require(HexColor(hex: "#CF4410"))
        let darkAccent = try #require(HexColor(hex: "#E8551F"))
        let white = try #require(HexColor(hex: "#FFFFFF"))
        let black = try #require(HexColor(hex: "#000000"))

        // Text in the accent color on the page background.
        #expect(lightAccent.contrastRatio(with: white) >= 4.5)
        #expect(darkAccent.contrastRatio(with: black) >= 4.5)
        // White button labels on the accent color (large, bold text needs 3:1).
        #expect(darkAccent.contrastRatio(with: white) >= 3)
    }

    @Test func everySampleBrandKeepsItsTextReadable() throws {
        for business in try SampleFixtures.load().businesses {
            let brand = business.summary.brand
            let background = try #require(HexColor(hex: brand.backgroundColor))
            let foreground = try #require(HexColor(hex: brand.foregroundColor))
            #expect(background.contrastRatio(with: foreground) >= 4.5, "\(business.summary.name) title text")
        }
    }
}
