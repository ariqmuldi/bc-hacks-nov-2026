import Foundation

/// Formats the API's integer cents as currency.
enum MoneyFormatting {
    /// For example `"$5.50"`, or `"$12"` when there are no cents to show.
    static func text(forCents cents: Int, currencyCode: String = "CAD", locale: Locale = .current) -> String {
        let amount = Decimal(cents) / 100
        let fractionDigits = cents % 100 == 0 ? 0 : 2
        return amount.formatted(
            .currency(code: currencyCode)
                .presentation(.narrow)
                .precision(.fractionLength(fractionDigits))
                .locale(locale))
    }

    /// Rounded to the nearest whole unit, for estimates where cents would suggest false precision.
    static func roundedText(forCents cents: Int, currencyCode: String = "CAD", locale: Locale = .current) -> String {
        let wholeUnits = Int((Double(cents) / 100).rounded())
        return text(forCents: wholeUnits * 100, currencyCode: currencyCode, locale: locale)
    }
}
