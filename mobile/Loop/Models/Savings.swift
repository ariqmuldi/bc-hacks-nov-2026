/// How much the caller has saved through rewards, as defined by `Savings` in docs/api.md.
struct Savings: Codable, Sendable, Hashable {
    struct BusinessShare: Codable, Sendable, Hashable, Identifiable {
        let businessID: String
        let businessName: String
        let savedCents: Int
        let rewardsRedeemed: Int

        var id: String { businessID }

        private enum CodingKeys: String, CodingKey {
            case businessID = "businessId"
            case businessName
            case savedCents
            case rewardsRedeemed
        }
    }

    let currency: String
    let totalSavedCents: Int
    let thisMonthCents: Int
    let rewardsRedeemed: Int
    let byBusiness: [BusinessShare]

    static let empty = Savings(
        currency: "CAD", totalSavedCents: 0, thisMonthCents: 0, rewardsRedeemed: 0, byBusiness: [])
}
