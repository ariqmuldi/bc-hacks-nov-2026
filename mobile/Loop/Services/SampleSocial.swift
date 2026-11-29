/// Made-up friends and their visits.
///
/// The API has no social graph yet, so these are hardcoded mock data shown on top of whatever
/// businesses the app has, sample or live. Real friends would come from the server.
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

    /// Friends who've been to a business, most recent first. Businesses outside the sample set,
    /// such as the live server's, get one to four friends picked from their id, so the same
    /// faces show up there on every launch.
    static func friends(visiting businessID: String) -> [Friend] {
        if let visitorIDs = visitsByBusinessID[businessID] {
            let byID = Dictionary(uniqueKeysWithValues: friends.map { ($0.id, $0) })
            return visitorIDs.compactMap { byID[$0] }
        }
        let seed = stableSeed(businessID)
        let count = 1 + seed % 4
        let start = (seed / 4) % friends.count
        return (0..<count).map { friends[(start + $0) % friends.count] }
    }

    /// Recent things friends did at these businesses, newest first. Uses the hand-written
    /// sample feed when the sample businesses are loaded, and builds one otherwise.
    static func activity(at businesses: [BusinessSummary]) -> [FriendActivity] {
        let businessIDs = Set(businesses.map(\.id))
        let sampleFeed = activity
        if sampleFeed.allSatisfy({ businessIDs.contains($0.businessID) }) {
            return sampleFeed
        }
        return businesses.prefix(6).enumerated().compactMap { index, business in
            guard let friend = friends(visiting: business.id).first else { return nil }
            let reward = rewardPhrase(business.program.rewardTitle)
            let actions = [
                "got \(reward)", "collected double stamps", "tried somewhere new",
                "is 1 visit from \(reward)", "got a stamp", "gifted \(reward)",
            ]
            return FriendActivity(
                id: "\(friend.id)-\(business.id)", friend: friend, action: actions[index % actions.count],
                businessID: business.id, businessName: business.name, daysAgo: index / 2)
        }
    }

    /// Recent things friends did at the sample businesses, newest first.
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

    // MARK: - Helpers

    /// "Free coffee" reads as "a free coffee"; "$10 off" stays as it is.
    private static func rewardPhrase(_ rewardTitle: String) -> String {
        rewardTitle.lowercased().hasPrefix("free ") ? "a \(rewardTitle.lowercased())" : rewardTitle
    }

    /// A number derived from the text that stays the same between launches, unlike `hashValue`.
    private static func stableSeed(_ text: String) -> Int {
        text.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0x7fff_ffff }
    }
}
