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
        #expect(SampleSocial.friends(visiting: "biz_unknown").isEmpty)
    }
}
