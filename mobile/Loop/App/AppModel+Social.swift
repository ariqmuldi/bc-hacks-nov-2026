extension AppModel {
    /// Friends appear only with sample data: the API has no social graph yet, and made-up friends
    /// next to the user's real cards would present sample data as theirs.
    var showsSampleFriends: Bool {
        store.source == .sample
    }

    /// Friends who've been to a business, most recent first.
    func friends(visiting business: BusinessSummary) -> [Friend] {
        showsSampleFriends ? SampleSocial.friends(visiting: business.id) : []
    }

    /// The faces on the invite row. Sample friends only with sample data, for the same reason as above.
    var inviteRowFriends: [Friend] {
        showsSampleFriends ? Array(SampleSocial.friends.suffix(3)) : []
    }

    /// The user's cards whose invite link can be shared, in the order the cards are listed.
    /// Empty when no business they belong to has referrals on.
    var invitableCards: [LoyaltyCard] {
        store.cards.filter { $0.shareableReferral != nil }
    }
}
