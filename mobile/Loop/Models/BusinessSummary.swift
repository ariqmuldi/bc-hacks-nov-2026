/// A business as it appears in lists, as defined by `BusinessSummary` in docs/api.md.
struct BusinessSummary: Codable, Sendable, Hashable, Identifiable {
    let id: String
    let slug: String
    let name: String
    let category: BusinessCategory
    let tagline: String
    let address: String
    let city: String
    let latitude: Double
    let longitude: Double
    /// Meters from the caller. `nil` when no location was available.
    var distanceMeters: Double?
    /// `nil` when the business hasn't set hours.
    var isOpenNow: Bool?
    /// For example `"7:00 AM – 6:00 PM"` or `"Closed"`. `nil` when the business hasn't set hours.
    var todayHours: String?
    let brand: Brand
    let program: LoyaltyProgram
    /// The business-wide offer running right now, if any.
    let activeOffer: Offer?
    let memberCount: Int
    let isNew: Bool
    /// The caller's card at this business, or `nil` when they haven't joined.
    var membership: MembershipSummary?

    var coordinate: Coordinate {
        Coordinate(latitude: latitude, longitude: longitude)
    }

    var isMember: Bool { membership != nil }
}
