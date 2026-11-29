/// Friends and their visits for the sample data.
///
/// The API has no social graph yet, so these only appear while the app is showing sample data
/// (see `AppModel.friends(visiting:)`). Real friends would come from the server.
enum SampleSocial {
    /// The person using the app.
    static let you = Friend(id: "me", name: "You", avatarName: "avatar-aiko")

    static let friends: [Friend] = [
        Friend(id: "maya", name: "Maya", avatarName: "avatar-maya"),
        Friend(id: "jordan", name: "Jordan", avatarName: "avatar-jordan"),
        Friend(id: "priya", name: "Priya", avatarName: "avatar-priya"),
        Friend(id: "leo", name: "Leo", avatarName: "avatar-leo"),
        Friend(id: "sam", name: "Sam", avatarName: "avatar-sam"),
        Friend(id: "noah", name: "Noah", avatarName: "avatar-noah"),
        Friend(id: "zara", name: "Zara", avatarName: "avatar-zara"),
    ]

    /// Which friends have been to each sample business, most recent first.
    static let visitsByBusinessID: [String: [String]] = [
        "biz_tidewater_tea": ["maya", "leo", "priya", "sam", "noah"],
        "biz_noodle_theory": ["jordan", "noah", "zara"],
        "biz_sugar_rush": ["priya", "maya"],
        "biz_paper_lantern": ["zara", "leo", "jordan", "maya"],
        "biz_rise_crumb": ["sam"],
        "biz_library_cafe": ["maya", "jordan"],
        "biz_dumpling_den": ["noah", "priya"],
        "biz_slice_society": ["leo", "sam", "jordan"],
        "biz_taqueria_luz": ["maya"],
        "biz_kiyomi_sushi": ["zara", "noah"],
        "biz_pedal_press": ["sam", "zara"],
    ]

    static func friends(visiting businessID: String) -> [Friend] {
        let byID = Dictionary(uniqueKeysWithValues: friends.map { ($0.id, $0) })
        return (visitsByBusinessID[businessID] ?? []).compactMap { byID[$0] }
    }

    /// Recent things friends did, newest first.
    static var activity: [FriendActivity] {
        let byID = Dictionary(uniqueKeysWithValues: friends.map { ($0.id, $0) })
        let rows: [(String, String, String, String, Int)] = [
            ("noah", "got a free ramen bowl", "biz_noodle_theory", "Noodle Theory", 0),
            ("maya", "collected double stamps", "biz_tidewater_tea", "Tidewater Tea", 0),
            ("sam", "tried somewhere new", "biz_rise_crumb", "Rise & Crumb Bakery", 1),
            ("zara", "is 1 visit from a free roll", "biz_kiyomi_sushi", "Kiyomi Sushi", 1),
            ("leo", "got a free slice", "biz_slice_society", "Slice Society", 2),
            ("priya", "gifted a free scoop", "biz_sugar_rush", "Sugar Rush Gelato", 3),
        ]
        return rows.compactMap { friendID, action, businessID, businessName, daysAgo in
            guard let friend = byID[friendID] else { return nil }
            return FriendActivity(
                id: "\(friendID)-\(businessID)", friend: friend, action: action, businessID: businessID,
                businessName: businessName, daysAgo: daysAgo)
        }
    }
}
