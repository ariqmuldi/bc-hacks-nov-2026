/// A person the user is connected to on Loop.
struct Friend: Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    /// The avatar's name in the asset catalog.
    let avatarName: String
}

/// Something a friend did at a business, shown on the Friends tab.
struct FriendActivity: Identifiable, Hashable, Sendable {
    let id: String
    let friend: Friend
    /// What happened, phrased to follow the friend's name: "got a free ramen bowl".
    let action: String
    let businessID: String
    let businessName: String
    let daysAgo: Int
}
