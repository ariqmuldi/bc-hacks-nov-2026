/// The response of `GET /health`.
struct HealthStatus: Codable, Sendable, Hashable {
    let ok: Bool
    let name: String
    let version: String
    /// Whether `GET /cards/{id}/pass` can return a signed Apple Wallet pass.
    let walletPassesEnabled: Bool
}
