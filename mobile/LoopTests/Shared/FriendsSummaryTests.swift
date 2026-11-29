import Testing

@testable import Loop

struct FriendsSummaryTests {
    private let friends = SampleSocial.friends

    @Test func namesUpToThreeFriendsThenCounts() {
        #expect(FriendsSummary.text(for: []) == nil)
        #expect(FriendsSummary.text(for: Array(friends.prefix(1))) == "Maya has been")
        #expect(FriendsSummary.text(for: Array(friends.prefix(2))) == "Maya and Jordan have been")
        #expect(FriendsSummary.text(for: Array(friends.prefix(3))) == "Maya, Jordan and Priya have been")
        #expect(FriendsSummary.text(for: Array(friends.prefix(5))) == "Maya and 4 friends have been")
    }

    @Test func daysAgoReadsNaturally() {
        #expect(FriendsSummary.daysAgoText(0) == "Today")
        #expect(FriendsSummary.daysAgoText(1) == "Yesterday")
        #expect(FriendsSummary.daysAgoText(4) == "4 days ago")
    }

    @Test func sampleFriendsMatchTheSampleBusinesses() {
        let businessIDs = Set(SampleData.businesses.map(\.id))
        #expect(Set(SampleSocial.visitsByBusinessID.keys).isSubset(of: businessIDs))
        #expect(
            SampleSocial.friends(visiting: "biz_tidewater_tea").map(\.name) == ["Maya", "Leo", "Priya", "Sam", "Noah"])
    }

    @Test func businessesOutsideTheSampleSetGetTheSameFriendsEveryTime() {
        let visitors = SampleSocial.friends(visiting: "biz_8f3a2c")
        #expect((1...4).contains(visitors.count))
        #expect(Set(visitors).count == visitors.count)
        #expect(SampleSocial.friends(visiting: "biz_8f3a2c") == visitors)
    }

    @Test func buildsAFeedForBusinessesOutsideTheSampleSet() {
        let sample = SampleData.businesses
        #expect(SampleSocial.activity(at: sample) == SampleSocial.activity)

        let live = [
            TestData.business(id: "biz_a1", name: "Grindstone", rewardTitle: "Free espresso drink"),
            TestData.business(id: "biz_b2", name: "Paper Crane", rewardTitle: "$10 off"),
            TestData.business(id: "biz_c3", name: "Matcha Hour"),
        ]
        let feed = SampleSocial.activity(at: live)
        #expect(feed.map(\.businessID) == live.map(\.id))
        #expect(feed.first?.action == "got a free espresso drink")
    }
}
