import Testing

@testable import Loop

struct ReferralCopyTests {
    private let cafe = "The Library Café"

    @Test func headlineNamesTheBusiness() {
        #expect(ReferralCopy.headline(businessName: cafe) == "Invite a friend to The Library Café")
    }

    @Test func offerSaysWhatBothSidesGet() {
        let referral = TestData.referral(friendStamps: 1, friendStartStamps: 2, referrerStamps: 1)
        #expect(
            ReferralCopy.offer(for: referral, businessName: cafe)
                == "They start with 2 stamps, and you get 1 bonus stamp when they first visit.")

        let generous = TestData.referral(friendStamps: 2, friendStartStamps: 3, referrerStamps: 2)
        #expect(
            ReferralCopy.offer(for: generous, businessName: cafe)
                == "They start with 3 stamps, and you get 2 bonus stamps when they first visit.")
    }

    @Test func offerLeavesOutTheInvitersBonusWhenThereIsNone() {
        let referral = TestData.referral(friendStamps: 1, friendStartStamps: 2, referrerStamps: 0)
        #expect(ReferralCopy.offer(for: referral, businessName: cafe) == "They start with 2 stamps.")
    }

    @Test func offerLeavesOutTheFriendsBonusWhenThereIsNone() {
        let referral = TestData.referral(friendStamps: 0, friendStartStamps: 1, referrerStamps: 1)
        #expect(ReferralCopy.offer(for: referral, businessName: cafe) == "You get 1 bonus stamp when they first visit.")
    }

    @Test func offerPromisesNothingWhenNeitherSideGetsABonus() {
        let referral = TestData.referral(friendStamps: 0, friendStartStamps: 1, referrerStamps: 0)
        #expect(
            ReferralCopy.offer(for: referral, businessName: cafe) == "Send them your link to join The Library Café.")
    }

    @Test func offerTreatsNegativeOrInconsistentNumbersSafely() {
        let negative = TestData.referral(friendStamps: -1, friendStartStamps: 0, referrerStamps: -2)
        #expect(
            ReferralCopy.offer(for: negative, businessName: cafe) == "Send them your link to join The Library Café.")

        // A start below the bonus can't be right; never claim fewer stamps than the bonus itself.
        let inconsistent = TestData.referral(friendStamps: 2, friendStartStamps: 1, referrerStamps: 0)
        #expect(ReferralCopy.offer(for: inconsistent, businessName: cafe) == "They start with 2 stamps.")
    }

    @Test func progressAppearsOnceAFriendJoins() {
        #expect(ReferralCopy.progress(for: TestData.referral(friendsJoined: 0)) == nil)
        #expect(ReferralCopy.progress(for: TestData.referral(friendsJoined: 1)) == "1 friend joined")
        #expect(ReferralCopy.progress(for: TestData.referral(friendsJoined: 3)) == "3 friends joined")
        #expect(
            ReferralCopy.progress(for: TestData.referral(friendsJoined: 1, friendsRewarded: 1))
                == "1 friend joined · 1 bonus earned")
        #expect(
            ReferralCopy.progress(for: TestData.referral(friendsJoined: 4, friendsRewarded: 2))
                == "4 friends joined · 2 bonuses earned")
    }

    @Test func progressNeverClaimsMoreBonusesThanFriends() {
        #expect(
            ReferralCopy.progress(for: TestData.referral(friendsJoined: 1, friendsRewarded: 5))
                == "1 friend joined · 1 bonus earned")
        #expect(
            ReferralCopy.progress(for: TestData.referral(friendsJoined: 2, friendsRewarded: -1)) == "2 friends joined")
    }

    @Test func shareMessageMentionsTheStartOnlyWhenItIsABonus() {
        #expect(
            ReferralCopy.shareMessage(
                for: TestData.referral(friendStamps: 1, friendStartStamps: 2), businessName: cafe)
                == "Join me at The Library Café on Loop. You'll start with 2 stamps.")
        #expect(
            ReferralCopy.shareMessage(
                for: TestData.referral(friendStamps: 0, friendStartStamps: 1), businessName: cafe)
                == "Join me at The Library Café on Loop.")
        #expect(ReferralCopy.shareSubject(businessName: cafe) == "Join me at The Library Café")
    }

    @Test func rowWordingDependsOnHowManyCardsCanInvite() {
        #expect(ReferralCopy.rowTitle(businessNames: [cafe]) == "Invite a friend to The Library Café")
        #expect(ReferralCopy.rowTitle(businessNames: [cafe, "Noodle Theory"]) == "Invite a friend")
        #expect(
            ReferralCopy.rowSubtitle(forCardCount: 2, friendBonusCardCount: 2)
                == "Friends start with bonus stamps at 2 of your places.")
        #expect(
            ReferralCopy.rowSubtitle(forCardCount: 3, friendBonusCardCount: 0)
                == "Share an invite to 3 of your places.")
    }

    @Test func rowSubtitleCountsOnlyPlacesThatGiveAFriendBonus() {
        #expect(
            ReferralCopy.rowSubtitle(forCardCount: 3, friendBonusCardCount: 1)
                == "Friends start with bonus stamps at 1 of your places.")
        #expect(
            ReferralCopy.rowSubtitle(forCardCount: 2, friendBonusCardCount: 5)
                == "Friends start with bonus stamps at 2 of your places.")
        #expect(
            ReferralCopy.rowSubtitle(forCardCount: 2, friendBonusCardCount: -1)
                == "Share an invite to 2 of your places.")
    }

    @Test func fineprintNamesTheBusiness() {
        #expect(ReferralCopy.fineprint(businessName: cafe) == "Only friends who are new to The Library Café count.")
    }

    @Test func stampCountsPluralize() {
        #expect(ReferralCopy.stamps(1) == "1 stamp")
        #expect(ReferralCopy.stamps(0) == "0 stamps")
        #expect(ReferralCopy.stamps(4) == "4 stamps")
        #expect(ReferralCopy.bonusStamps(1) == "1 bonus stamp")
        #expect(ReferralCopy.bonusStamps(3) == "3 bonus stamps")
    }
}
