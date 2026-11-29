import Foundation
import Testing

@testable import Loop

struct MoneyFormattingTests {
    @Test(arguments: [(550, "$5.50"), (1200, "$12"), (0, "$0"), (5, "$0.05"), (123_456, "$1,234.56")])
    func formatsCentsAsDollars(cents: Int, expected: String) {
        #expect(MoneyFormatting.text(forCents: cents, locale: TestData.canadianLocale) == expected)
    }

    @Test func keepsTheSymbolShortOutsideCanada() {
        // The wide form would be "CA$5.50", which is noise in an app that only handles one currency.
        #expect(MoneyFormatting.text(forCents: 550, locale: TestData.americanLocale) == "$5.50")
    }

    @Test(arguments: [(2384, "$24"), (1363, "$14"), (49, "$0"), (50, "$1"), (1200, "$12")])
    func roundsEstimatesToWholeDollars(cents: Int, expected: String) {
        #expect(MoneyFormatting.roundedText(forCents: cents, locale: TestData.canadianLocale) == expected)
    }

    @Test func supportsOtherCurrencies() {
        #expect(
            MoneyFormatting.text(forCents: 550, currencyCode: "EUR", locale: Locale(identifier: "en_IE")) == "€5.50")
    }
}
