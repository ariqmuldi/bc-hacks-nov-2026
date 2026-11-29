import Foundation
import Testing

@testable import Loop

struct DealPickerTests {
    private let calendar = TestData.vancouverCalendar

    @Test func offersAtYourPlacesComeFirstThenCloseCardsThenOtherOffers() {
        let yourOffer = TestData.business(id: "biz_yours", distanceMeters: 900, activeOffer: TestData.offer())
        let otherOffer = TestData.business(
            id: "biz_other", distanceMeters: 100, activeOffer: TestData.offer(id: "off_2", kind: .freeItem))
        let close = TestData.business(id: "biz_close", distanceMeters: 300, stampsRequired: 8)
        let far = TestData.business(id: "biz_far", distanceMeters: 50)
        let cards = [
            TestData.card(id: "crd_yours", business: yourOffer, stamps: 2),
            TestData.card(id: "crd_close", business: close, stamps: 6),
            TestData.card(id: "crd_far", business: far, stamps: 1),
        ]

        let picks = DealPicker.picks(
            businesses: [otherOffer, close, far, yourOffer], cards: cards, now: TestData.now, calendar: calendar)

        #expect(picks.map(\.id) == ["biz_yours", "biz_close", "biz_other"])
    }

    @Test func linesUseTheUsersProgress() {
        let tea = TestData.business(id: "biz_tea", activeOffer: TestData.offer(), stampsRequired: 8)
        let ramen = TestData.business(id: "biz_ramen", stampsRequired: 8, rewardTitle: "Free ramen bowl")
        let cards = [
            TestData.card(id: "crd_tea", business: tea, stamps: 2),
            TestData.card(id: "crd_ramen", business: ramen, stamps: 7),
        ]

        let picks = DealPicker.picks(businesses: [tea, ramen], cards: cards, now: TestData.now, calendar: calendar)

        #expect(picks[0].line == "Double stamps. You're at 2 of 8.")
        #expect(picks[1].line == "1 more and your free ramen bowl is on them.")
        #expect(picks[1].tag == "1 visit away")
    }

    @Test func readyRewardsArentPickedAsCloseCards() {
        let cafe = TestData.business(id: "biz_cafe")
        let ready = TestData.card(id: "crd_cafe", business: cafe, stamps: 9, rewards: [TestData.reward()])
        #expect(DealPicker.picks(businesses: [cafe], cards: [ready], now: TestData.now, calendar: calendar).isEmpty)
    }

    @Test func picksAreCapped() {
        let businesses = (0..<10).map {
            TestData.business(id: "biz_\($0)", distanceMeters: Double($0), activeOffer: TestData.offer(id: "off_\($0)"))
        }
        #expect(
            DealPicker.picks(businesses: businesses, cards: [], now: TestData.now, calendar: calendar).count
                == DealPicker.limit)
    }

    @Test func endingTextDependsOnHowSoon() {
        let now = TestData.vancouverTime(hour: 12)
        let tonight = TestData.vancouverTime(hour: 21)
        let friday = TestData.vancouverTime(hour: 12, dayOffset: 2)
        let later = TestData.vancouverTime(hour: 12, dayOffset: 20)

        #expect(DealPicker.endsText(tonight, now: now, calendar: calendar) == "Today only")
        #expect(DealPicker.endsText(friday, now: now, calendar: calendar) == "Ends Friday")
        #expect(DealPicker.endsText(later, now: now, calendar: calendar) == "Ends Dec 15")
        #expect(DealPicker.endsText(nil, now: now, calendar: calendar) == "On now")
    }

    @Test func greetingNamesTheDayAndItsPart() {
        #expect(DayPart.greeting(for: TestData.vancouverTime(hour: 9), calendar: calendar) == "Wednesday morning")
        #expect(DayPart.greeting(for: TestData.vancouverTime(hour: 15), calendar: calendar) == "Wednesday afternoon")
        #expect(DayPart.greeting(for: TestData.vancouverTime(hour: 19), calendar: calendar) == "Wednesday evening")
        #expect(DayPart.greeting(for: TestData.vancouverTime(hour: 23), calendar: calendar) == "Wednesday night")
    }
}
