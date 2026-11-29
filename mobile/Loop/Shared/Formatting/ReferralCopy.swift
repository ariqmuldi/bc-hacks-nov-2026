/// The wording for inviting a friend with a card's referral link. It only promises what the
/// referral actually pays: a bonus of zero is left out rather than shown as "+0".
enum ReferralCopy {
    /// "Invite a friend to The Library Café".
    static func headline(businessName: String) -> String {
        "Invite a friend to \(businessName)"
    }

    /// What each side gets, as one sentence:
    /// "They start with 2 stamps, and you get 1 bonus stamp when they first visit."
    static func offer(for referral: CardReferral, businessName: String) -> String {
        let friendBonus = max(referral.friendStamps, 0)
        let yourBonus = max(referral.referrerStamps, 0)
        let start = stamps(max(referral.friendStartStamps, friendBonus))

        switch (friendBonus > 0, yourBonus > 0) {
        case (true, true):
            return "They start with \(start), and you get \(bonusStamps(yourBonus)) when they first visit."
        case (true, false):
            return "They start with \(start)."
        case (false, true):
            return "You get \(bonusStamps(yourBonus)) when they first visit."
        case (false, false):
            return "Send them your link to join \(businessName)."
        }
    }

    /// How the link has done so far: "2 friends joined · 1 bonus earned". `nil` until someone joins.
    static func progress(for referral: CardReferral) -> String? {
        let joined = referral.friendsJoined
        guard joined > 0 else { return nil }
        let joinedText = joined == 1 ? "1 friend joined" : "\(joined) friends joined"
        let rewarded = min(max(referral.friendsRewarded, 0), joined)
        guard rewarded > 0 else { return joinedText }
        let rewardedText = rewarded == 1 ? "1 bonus earned" : "\(rewarded) bonuses earned"
        return "\(joinedText) · \(rewardedText)"
    }

    /// The rule the server applies, so nobody is surprised when an existing customer earns nothing.
    static func fineprint(businessName: String) -> String {
        "Only friends who are new to \(businessName) count."
    }

    /// The text sent along with the link: "Join me at The Library Café on Loop. You'll start with 2 stamps."
    static func shareMessage(for referral: CardReferral, businessName: String) -> String {
        let invitation = "Join me at \(businessName) on Loop."
        guard referral.friendStamps > 0 else { return invitation }
        let start = stamps(max(referral.friendStartStamps, referral.friendStamps))
        return "\(invitation) You'll start with \(start)."
    }

    /// The share sheet's subject line, used by email: "Join me at The Library Café".
    static func shareSubject(businessName: String) -> String {
        "Join me at \(businessName)"
    }

    /// The invite row's title, for one or several cards that can invite.
    static func rowTitle(businessNames: [String]) -> String {
        if businessNames.count == 1, let name = businessNames.first {
            return headline(businessName: name)
        }
        return "Invite a friend"
    }

    /// The invite row's second line when several cards can invite. It counts only the places that
    /// really give a friend bonus stamps, so it never claims a bonus at a place that has none.
    static func rowSubtitle(forCardCount count: Int, friendBonusCardCount: Int) -> String {
        let bonusPlaces = min(max(friendBonusCardCount, 0), count)
        guard bonusPlaces > 0 else { return "Share an invite to \(count) of your places." }
        return "Friends start with bonus stamps at \(bonusPlaces) of your places."
    }

    /// "1 stamp", "3 stamps".
    static func stamps(_ count: Int) -> String {
        count == 1 ? "1 stamp" : "\(count) stamps"
    }

    /// "1 bonus stamp", "2 bonus stamps".
    static func bonusStamps(_ count: Int) -> String {
        count == 1 ? "1 bonus stamp" : "\(count) bonus stamps"
    }
}
