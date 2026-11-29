import Testing

@testable import Loop

struct StampEmojiTests {
    @Test(arguments: [
        ("Free slice", "Slice Society", BusinessCategory.restaurant, "🍕"),
        ("Free bubble tea", "Tidewater Tea", .bubbleTea, "🧋"),
        ("Free coffee", "The Library Café", .coffee, "☕️"),
        ("Free ramen bowl", "Noodle Theory", .restaurant, "🍜"),
        ("Free hand roll", "Kiyomi Sushi", .restaurant, "🍣"),
        ("Free taco plate", "Taqueria Luz", .restaurant, "🌮"),
        ("Free pastry", "Rise & Crumb Bakery", .bakery, "🥐"),
        ("Free scoop", "Sugar Rush Gelato", .dessert, "🍨"),
        ("Free haircut", "Fade Room", .barber, "💈"),
    ])
    func readsTheRewardFirst(reward: String, name: String, category: BusinessCategory, expected: String) {
        #expect(StampEmoji.emoji(rewardTitle: reward, name: name, category: category) == expected)
    }

    @Test func fallsBackToTheName() {
        #expect(StampEmoji.emoji(rewardTitle: "Free basket", name: "Dumpling Den", category: .restaurant) == "🥟")
        #expect(StampEmoji.emoji(rewardTitle: "$10 off", name: "Paper Lantern Books", category: .retail) == "📚")
    }

    @Test func fallsBackToTheCategory() {
        #expect(StampEmoji.emoji(rewardTitle: "$5 off", name: "Corner Shop", category: .retail) == "🛍️")
        #expect(StampEmoji.emoji(rewardTitle: "Free visit", name: "Studio 9", category: .other) == "⭐️")
    }

    @Test func prefersTheMoreSpecificDrink() {
        // "Bubble tea" is checked before plain "tea".
        #expect(StampEmoji.emoji(rewardTitle: "Free milk tea", name: "Leaf", category: .bubbleTea) == "🧋")
        #expect(StampEmoji.emoji(rewardTitle: "Free pot of tea", name: "Leaf", category: .coffee) == "🍵")
    }

    @Test func matchesWholeWordsOnly() {
        // "steak" contains "tea" but isn't tea.
        #expect(StampEmoji.emoji(rewardTitle: "Free steak", name: "Grill", category: .restaurant) == "🍽️")
    }
}
