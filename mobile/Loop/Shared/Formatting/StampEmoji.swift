import Foundation

/// The emoji that stands for one stamp at a business: what you buy there.
///
/// It's worked out from the reward and the business's name ("Free slice" gives a pizza slice), falling
/// back to the category, so every shop gets a fitting stamp without designing anything.
enum StampEmoji {
    static func emoji(for business: BusinessSummary) -> String {
        emoji(rewardTitle: business.program.rewardTitle, name: business.name, category: business.category)
    }

    static func emoji(rewardTitle: String, name: String, category: BusinessCategory) -> String {
        for text in [rewardTitle, name] {
            if let match = keywords.first(where: { entry in entry.words.contains { contains(text, word: $0) } }) {
                return match.emoji
            }
        }
        return emoji(for: category)
    }

    /// The emoji for a category, also used on the category filters.
    static func emoji(for category: BusinessCategory) -> String {
        switch category {
        case .coffee: "☕️"
        case .bubbleTea: "🧋"
        case .bakery: "🥐"
        case .restaurant: "🍽️"
        case .dessert: "🍨"
        case .barber: "💈"
        case .salon: "💇"
        case .fitness: "🏋️"
        case .retail: "🛍️"
        case .other: "⭐️"
        }
    }

    /// Checked in order, so "bubble tea" wins over "tea".
    private static let keywords: [(words: [String], emoji: String)] = [
        (["bubble tea", "boba", "milk tea"], "🧋"),
        (["coffee", "latte", "espresso", "cappuccino", "café", "cafe"], "☕️"),
        (["matcha", "tea"], "🍵"),
        (["slice", "pizza"], "🍕"),
        (["ramen", "noodle", "pho", "udon"], "🍜"),
        (["dumpling", "bao"], "🥟"),
        (["sushi", "hand roll", "maki", "sashimi"], "🍣"),
        (["taco", "burrito", "taqueria"], "🌮"),
        (["burger"], "🍔"),
        (["sandwich"], "🥪"),
        (["salad", "bowl"], "🥗"),
        (["croissant", "pastry", "pastries", "bakery", "bread", "bun"], "🥐"),
        (["donut", "doughnut"], "🍩"),
        (["gelato", "ice cream", "scoop"], "🍨"),
        (["cake", "cupcake", "cookie"], "🧁"),
        (["juice", "smoothie"], "🥤"),
        (["haircut", "barber", "fade", "trim"], "💈"),
        (["book"], "📚"),
        (["yoga", "pilates"], "🧘"),
        (["cycle", "cycling", "spin", "pedal"], "🚴"),
        (["class", "gym", "workout"], "🏋️"),
    ]

    /// Whole words only, allowing a plural, so "tea" doesn't match "steak" but "books" matches "book".
    private static func contains(_ text: String, word: String) -> Bool {
        let pattern = "\\b" + NSRegularExpression.escapedPattern(for: word) + "(e?s)?\\b"
        return text.range(of: pattern, options: [.regularExpression, .caseInsensitive, .diacriticInsensitive]) != nil
    }
}
