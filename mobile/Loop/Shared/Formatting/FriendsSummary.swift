/// Short sentences about which friends have been somewhere.
enum FriendsSummary {
    /// "Maya has been", "Maya and Leo have been", "Maya, Leo and Priya have been",
    /// or "Maya and 4 friends have been". `nil` when nobody has.
    static func text(for friends: [Friend]) -> String? {
        let names = friends.map(\.name)
        switch names.count {
        case 0:
            return nil
        case 1:
            return "\(names[0]) has been"
        case 2:
            return "\(names[0]) and \(names[1]) have been"
        case 3:
            return "\(names[0]), \(names[1]) and \(names[2]) have been"
        default:
            return "\(names[0]) and \(names.count - 1) friends have been"
        }
    }

    /// "Today", "Yesterday" or "3 days ago".
    static func daysAgoText(_ days: Int) -> String {
        switch days {
        case ...0: "Today"
        case 1: "Yesterday"
        default: "\(days) days ago"
        }
    }
}
