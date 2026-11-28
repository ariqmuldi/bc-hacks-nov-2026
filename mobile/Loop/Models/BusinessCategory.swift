/// The kind of business, as defined by `Category` in docs/api.md.
enum BusinessCategory: String, Codable, Sendable, Hashable, CaseIterable, Identifiable {
    case coffee
    case bubbleTea = "bubble_tea"
    case bakery
    case restaurant
    case dessert
    case barber
    case salon
    case fitness
    case retail
    case other

    var id: String { rawValue }

    /// Categories added by a newer server decode as `.other` instead of failing.
    init(from decoder: any Decoder) throws {
        let rawValue = try decoder.singleValueContainer().decode(String.self)
        self = BusinessCategory(rawValue: rawValue) ?? .other
    }

    var displayName: String {
        switch self {
        case .coffee: "Coffee"
        case .bubbleTea: "Bubble tea"
        case .bakery: "Bakery"
        case .restaurant: "Food"
        case .dessert: "Dessert"
        case .barber: "Barber"
        case .salon: "Salon"
        case .fitness: "Fitness"
        case .retail: "Shops"
        case .other: "Other"
        }
    }

    /// SF Symbol that represents the category.
    var symbolName: String {
        switch self {
        case .coffee: "cup.and.saucer.fill"
        case .bubbleTea: "takeoutbag.and.cup.and.straw.fill"
        case .bakery: "oven.fill"
        case .restaurant: "fork.knife"
        case .dessert: "birthday.cake.fill"
        case .barber: "scissors"
        case .salon: "comb.fill"
        case .fitness: "dumbbell.fill"
        case .retail: "bag.fill"
        case .other: "storefront.fill"
        }
    }
}
