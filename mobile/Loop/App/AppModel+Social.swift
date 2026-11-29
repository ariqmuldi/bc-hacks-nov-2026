extension AppModel {
    // The API has no social graph yet, so friends are hardcoded mock data (`SampleSocial`)
    // shown with sample and live data alike.

    /// Friends who've been to a business, most recent first.
    func friends(visiting business: BusinessSummary) -> [Friend] {
        SampleSocial.friends(visiting: business.id)
    }

    /// Recent things friends did at the loaded businesses, newest first.
    var friendActivity: [FriendActivity] {
        SampleSocial.activity(at: store.businesses)
    }

    /// The faces on the invite row.
    var inviteRowFriends: [Friend] {
        Array(SampleSocial.friends.suffix(3))
    }

    /// The user's cards whose invite link can be shared, in the order the cards are listed.
    /// Empty when no business they belong to has referrals on.
    var invitableCards: [LoyaltyCard] {
        store.cards.filter { $0.shareableReferral != nil }
    }
}
