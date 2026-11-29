import Foundation
import Testing

@testable import Loop

struct DistanceFormattingTests {
    @Test(arguments: [
        (0.0, "0 m"),
        (4.0, "0 m"),
        (240.0, "240 m"),
        (244.0, "240 m"),
        (246.0, "250 m"),
        (994.0, "990 m"),
        (996.0, "1.0 km"),
        (1240.0, "1.2 km"),
        (12_480.0, "12.5 km"),
        (-50.0, "0 m"),
    ])
    func usesMetersAndKilometersWhereTheyAreUsed(meters: Double, expected: String) {
        #expect(DistanceFormatting.text(forMeters: meters, locale: TestData.canadianLocale) == expected)
    }

    @Test func dropsTheDecimalForLongDistances() {
        #expect(DistanceFormatting.text(forMeters: 1_303_400, locale: TestData.canadianLocale) == "1,303 km")
    }

    @Test(arguments: [
        (30.0, "100 ft"),
        (240.0, "800 ft"),
        (300.0, "0.2 mi"),
        (1609.344, "1.0 mi"),
        (8000.0, "5.0 mi"),
    ])
    func usesFeetAndMilesInTheUnitedStates(meters: Double, expected: String) {
        #expect(DistanceFormatting.text(forMeters: meters, locale: TestData.americanLocale) == expected)
    }

    @Test func usesTheLocalesDecimalSeparator() {
        #expect(DistanceFormatting.text(forMeters: 1240, locale: Locale(identifier: "fr_CA")) == "1,2 km")
    }

    @Test(arguments: [
        (0.0, "1 min walk"), (79.0, "1 min walk"), (81.0, "2 min walk"), (240.0, "3 min walk"), (800.0, "10 min walk"),
    ])
    func estimatesWalkingTime(meters: Double, expected: String) {
        #expect(DistanceFormatting.walkingText(forMeters: meters) == expected)
    }
}
