/// A business's stamp card program, as defined by `Program` in docs/api.md.
struct LoyaltyProgram: Codable, Sendable, Hashable, Identifiable {
    let id: String
    let name: String
    /// One line that explains the deal, for example "Buy 9, get your 10th coffee free".
    let summary: String
    let stampsRequired: Int
    let rewardTitle: String
    let rewardValueCents: Int
}
