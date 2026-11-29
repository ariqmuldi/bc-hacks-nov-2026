import Foundation
import Testing

@testable import Loop

/// Decodes every type in docs/api.md from the bundled example responses.
struct ContractDecodingTests {
    @Test func healthDecodes() throws {
        let health: HealthStatus = try TestData.decodeFixture("health")
        #expect(health == HealthStatus(ok: true, name: "loop", version: "0.1.0", walletPassesEnabled: false))
    }

    @Test func deviceRegistrationDecodes() throws {
        let registration: APIResponse.DeviceRegistration = try TestData.decodeFixture("device-registration")
        #expect(registration.deviceToken == "ldt_sample_3f9c2b7a")
        #expect(registration.consumerID == "con_sample_01")
    }

    @Test func businessSummariesDecode() throws {
        let response: APIResponse.Businesses = try TestData.decodeFixture("businesses")
        #expect(response.businesses.count == 12)

        let cafe = try #require(response.businesses.first { $0.id == "biz_library_cafe" })
        #expect(cafe.slug == "the-library-cafe")
        #expect(cafe.name == "The Library Café")
        #expect(cafe.category == .coffee)
        #expect(cafe.latitude == 49.2676)
        #expect(cafe.longitude == -123.2529)
        #expect(cafe.distanceMeters == nil)
        #expect(cafe.isOpenNow == nil)
        #expect(cafe.todayHours == nil)
        #expect(cafe.brand.backgroundColor == "#1F3A2E")
        #expect(cafe.brand.stampIcon == .cup)
        #expect(cafe.brand.logoText == "LC")
        #expect(cafe.brand.logoURL == nil)
        #expect(cafe.program.stampsRequired == 10)
        #expect(cafe.program.rewardValueCents == 550)
        #expect(cafe.activeOffer == nil)
        #expect(cafe.memberCount == 184)
        #expect(!cafe.isNew)
        #expect(
            cafe.membership
                == MembershipSummary(cardID: "crd_library_cafe", stamps: 7, stampsRequired: 10, rewardsAvailable: 1))

        let bakery = try #require(response.businesses.first { $0.id == "biz_rise_crumb" })
        #expect(bakery.membership == nil)
        #expect(bakery.isNew)
        #expect(bakery.category == .bakery)
    }

    @Test func offersDecodeWithAndWithoutAnEndDate() throws {
        let response: APIResponse.Businesses = try TestData.decodeFixture("businesses")

        let doubleStamps = try #require(response.businesses.first { $0.id == "biz_tidewater_tea" }?.activeOffer)
        #expect(doubleStamps.kind == .doubleStamps)
        #expect(doubleStamps.title == "Double stamps")
        #expect(doubleStamps.endsAt == LoopJSON.parseDate("2026-12-03T20:00:00.000Z"))

        let ongoing = try #require(response.businesses.first { $0.id == "biz_pedal_press" }?.activeOffer)
        #expect(ongoing.kind == .bogo)
        #expect(ongoing.endsAt == nil)
    }

    @Test func businessDetailDecodesSummaryAndExtras() throws {
        struct Envelope: Decodable {
            let businesses: [BusinessDetail]
        }
        let envelope: Envelope = try TestData.decodeFixture("business-details")
        let barber = try #require(envelope.businesses.first { $0.id == "biz_fade_factory" })

        #expect(barber.summary.name == "Fade Factory Barbers")
        #expect(barber.summary.category == .barber)
        #expect(barber.phone == "+1 604 555 0188")
        #expect(barber.website == nil)
        #expect(barber.hours.count == 7)
        #expect(barber.hours[0] == DayHours(day: 0, opens: nil, closes: nil))
        #expect(barber.hours[2] == DayHours(day: 2, opens: "10:00", closes: "19:00"))
        #expect(barber.offers.isEmpty)
        #expect(barber.terms == "One stamp per haircut. Rewards never expire.")
        #expect(!barber.description.isEmpty)
    }

    @Test func businessDetailRoundTripsThroughTheFlatShape() throws {
        struct Envelope: Decodable {
            let businesses: [BusinessDetail]
        }
        let envelope: Envelope = try TestData.decodeFixture("business-details")
        let original = try #require(envelope.businesses.first)

        let data = try LoopJSON.makeEncoder().encode(original)
        let decoded = try LoopJSON.makeDecoder().decode(BusinessDetail.self, from: data)
        #expect(decoded == original)
    }

    @Test func cardsDecode() throws {
        let response: APIResponse.Cards = try TestData.decodeFixture("cards")
        #expect(response.cards.map(\.id) == ["crd_library_cafe", "crd_noodle_theory", "crd_tidewater_tea"])

        let card = try #require(response.cards.first)
        #expect(card.businessID == "biz_library_cafe")
        #expect(card.business.name == "The Library Café")
        #expect(card.business.membership?.cardID == "crd_library_cafe")
        #expect(card.stamps == 7)
        #expect(card.stampsRequired == 10)
        #expect(card.rewardsAvailable == 1)
        #expect(card.lifetimeVisits == 37)
        #expect(card.totalSavedCents == 1650)
        #expect(card.joinedAt == LoopJSON.parseDate("2026-09-03T20:00:00.000Z"))
        #expect(card.lastVisitAt == LoopJSON.parseDate("2026-11-26T17:00:00.000Z"))
        #expect(card.marketingOptIn)
        #expect(card.scanCode == "LP-7K2M-9QXD")
        #expect(card.latestMessage?.body == "7/10. 3 more for a free coffee.")
        #expect(card.activeOffer == nil)
        #expect(!card.walletPassAvailable)
        #expect(card.webCardURL == URL(string: "http://localhost:3000/c/act_sample_library_cafe"))
        // A VIP card is drawn in the business's VIP design; the business itself keeps its own.
        #expect(card.isVip)
        #expect(card.brand.backgroundColor == "#141414")
        #expect(card.business.brand.backgroundColor != card.brand.backgroundColor)

        let other = try #require(response.cards.last)
        #expect(!other.isVip)
        #expect(other.brand == other.business.brand)

        let reward = try #require(card.rewards.first)
        #expect(reward.title == "Free coffee")
        #expect(reward.valueCents == 550)
        #expect(reward.expiresAt == LoopJSON.parseDate("2027-02-18T20:00:00.000Z"))
    }

    @Test func cardDetailDecodesActivityAndMessages() throws {
        struct Envelope: Decodable {
            let details: [CardDetail]
        }
        let envelope: Envelope = try TestData.decodeFixture("card-details")
        let detail = try #require(envelope.details.first { $0.card.id == "crd_library_cafe" })

        #expect(detail.activity.count == 8)
        #expect(detail.activity.first?.type == .stamp)
        #expect(detail.activity.first?.stampsDelta == 1)
        #expect(detail.activity.first?.detail == nil)
        #expect(detail.activity.contains { $0.type == .rewardEarned && $0.detail == "Free coffee" })
        #expect(detail.activity.contains { $0.type == .redeem })
        #expect(detail.activity.last?.type == .join)
        #expect(detail.messages.count == 3)
        #expect(detail.messages.first?.kind == .transactional)
        #expect(detail.messages.last?.kind == .marketing)
    }

    @Test func messagesDecodeNewestFirstWithTheirOffer() throws {
        let response: APIResponse.Messages = try TestData.decodeFixture("messages")
        #expect(response.messages.count == 7)
        #expect(response.messages.map(\.sentAt) == response.messages.map(\.sentAt).sorted(by: >))

        let newest = try #require(response.messages.first)
        #expect(newest.cardID == "crd_tidewater_tea")
        #expect(newest.businessID == "biz_tidewater_tea")
        #expect(newest.businessName == "Tidewater Tea")
        #expect(newest.kind == .marketing)
        #expect(newest.body == "We miss you! Double stamps through Friday.")
        #expect(newest.offer?.kind == .doubleStamps)
    }

    @Test func savingsDecode() throws {
        let response: APIResponse.SavingsSummary = try TestData.decodeFixture("savings")
        let savings = response.savings
        #expect(savings.currency == "CAD")
        #expect(savings.totalSavedCents == 3250)
        #expect(savings.thisMonthCents == 550)
        #expect(savings.rewardsRedeemed == 4)
        #expect(savings.byBusiness.map(\.businessID) == ["biz_library_cafe", "biz_noodle_theory"])
        #expect(savings.byBusiness.first?.savedCents == 1650)
        #expect(savings.byBusiness.first?.rewardsRedeemed == 3)
    }

    @Test func tapResultDecodes() throws {
        let response: APIResponse.Tap = try TestData.decodeFixture("tap-result")
        let result = response.result
        #expect(result.outcome == .stamped)
        #expect(result.message == "8/10. 2 more for a free coffee.")
        #expect(result.card?.stamps == 8)
        #expect(result.stampsEarned == 1)
        #expect(!result.rewardEarned)
        #expect(result.retryAfterSeconds == nil)
        #expect(!result.becameVip)
    }

    @Test func aTapThatMadeTheCardVipSaysSo() throws {
        let result: TapResult = try TestData.decode(
            """
            {"outcome":"stamped","message":"8/10.","card":null,"stampsEarned":1,"rewardEarned":false,
             "retryAfterSeconds":null,"tapSession":null,"becameVip":true}
            """)
        #expect(result.becameVip)
        #expect(TapOutcomePresentation(result: result).title == "You're a VIP now")
    }

    @Test func tapResultWithoutACardDecodes() throws {
        let result: TapResult = try TestData.decode(
            """
            {"outcome":"cooldown","message":"Already stamped.","card":null,"stampsEarned":0,
             "rewardEarned":false,"retryAfterSeconds":1740}
            """)
        #expect(result.outcome == .cooldown)
        #expect(result.card == nil)
        #expect(result.retryAfterSeconds == 1740)
    }

    @Test func tapResultWithARewardWaitingCarriesItsSession() throws {
        let waiting: TapResult = try TestData.decode(
            """
            {"outcome":"reward_available","message":"Your free coffee is ready.","card":null,"stampsEarned":0,
             "rewardEarned":false,"retryAfterSeconds":null,"tapSession":"ts_3kQ"}
            """)
        #expect(waiting.outcome == .rewardAvailable)
        #expect(waiting.tapSession == "ts_3kQ")

        let redeemed: TapResult = try TestData.decode(
            """
            {"outcome":"redeemed","message":"Enjoy!","card":null,"stampsEarned":0,"rewardEarned":false,
             "retryAfterSeconds":null,"tapSession":null}
            """)
        #expect(redeemed.outcome == .redeemed)
        #expect(redeemed.tapSession == nil)
    }

    @Test func errorEnvelopeMapsToADomainError() throws {
        let body = try SampleFixtures.data(named: "error")
        #expect(APIError(statusCode: 404, body: body) == .notFound("That business doesn't exist."))
    }

    // MARK: - Forward compatibility

    @Test func aCardFromAServerWithoutVipCardsUsesTheBusinessDesign() throws {
        let response: APIResponse.Cards = try TestData.decodeFixture("cards")
        let original = try #require(response.cards.first)
        var object = try #require(
            try JSONSerialization.jsonObject(with: LoopJSON.makeEncoder().encode(original)) as? [String: Any])
        object.removeValue(forKey: "vip")
        object.removeValue(forKey: "brand")
        let card = try LoopJSON.makeDecoder().decode(
            LoyaltyCard.self, from: JSONSerialization.data(withJSONObject: object))
        #expect(!card.isVip)
        #expect(card.brand == card.business.brand)
    }

    @Test func unknownEnumValuesFallBackInsteadOfFailing() throws {
        #expect(try TestData.decode("\"spaceship\"", as: BusinessCategory.self) == .other)
        #expect(try TestData.decode("\"rocket\"", as: StampIcon.self) == .star)
        #expect(try TestData.decode("\"mystery_box\"", as: Offer.Kind.self) == .other)
        #expect(try TestData.decode("\"transfer\"", as: ActivityItem.Kind.self) == .other)
        #expect(try TestData.decode("\"survey\"", as: LoopMessage.Kind.self) == .transactional)
        #expect(try TestData.decode("\"teleported\"", as: TapResult.Outcome.self) == .invalid)
    }

    @Test func knownEnumValuesUseTheContractSpelling() throws {
        #expect(try TestData.decode("\"bubble_tea\"", as: BusinessCategory.self) == .bubbleTea)
        #expect(try TestData.decode("\"double_stamps\"", as: Offer.Kind.self) == .doubleStamps)
        #expect(try TestData.decode("\"bonus_stamps\"", as: Offer.Kind.self) == .bonusStamps)
        #expect(try TestData.decode("\"free_item\"", as: Offer.Kind.self) == .freeItem)
        #expect(try TestData.decode("\"percent_off\"", as: Offer.Kind.self) == .percentOff)
        #expect(try TestData.decode("\"reward_earned\"", as: ActivityItem.Kind.self) == .rewardEarned)
        #expect(BusinessCategory.allCases.count == 10)
        #expect(StampIcon.allCases.count == 10)
    }

    @Test func unknownFieldsAreIgnoredAndMissingOptionalsAreNil() throws {
        let offer: Offer = try TestData.decode(
            """
            {"id":"off_1","kind":"bogo","title":"Two for one","description":"Bring a friend.",
             "fromTheFuture":{"nested":true}}
            """)
        #expect(offer.endsAt == nil)
        #expect(offer.kind == .bogo)
    }

    @Test func brandKeepsMalformedImageAddressesFromBreakingDecoding() throws {
        let brand: Brand = try TestData.decode(
            """
            {"backgroundColor":"#000000","foregroundColor":"#FFFFFF","labelColor":"#CCCCCC",
             "accentColor":"#FF0000","stampIcon":"paw","logoText":"X","logoUrl":"",
             "heroImageUrl":"https://example.com/a.png"}
            """)
        #expect(brand.logoURL == nil)
        #expect(brand.heroImageURL == URL(string: "https://example.com/a.png"))
        #expect(brand.stampIcon == .paw)
    }

    // MARK: - Dates

    @Test func datesDecodeWithAndWithoutMilliseconds() throws {
        let withMilliseconds = try #require(LoopJSON.parseDate("2026-11-28T08:15:00.000Z"))
        let withoutMilliseconds = try #require(LoopJSON.parseDate("2026-11-28T08:15:00Z"))
        #expect(withMilliseconds == withoutMilliseconds)
        #expect(withMilliseconds.timeIntervalSince1970 == 1_795_853_700)
        #expect(LoopJSON.parseDate("yesterday") == nil)
    }

    @Test func datesEncodeTheWayTheAPIWritesThem() throws {
        let date = Date(timeIntervalSince1970: 1_795_853_700.25)
        #expect(LoopJSON.formatDate(date) == "2026-11-28T08:15:00.250Z")
    }

    @Test func aBadDateFailsDecodingInsteadOfBecomingNow() {
        #expect(throws: DecodingError.self) {
            try TestData.decode(
                """
                {"id":"rwd_1","title":"Free coffee","valueCents":550,"earnedAt":"last tuesday","expiresAt":null}
                """, as: Reward.self)
        }
    }
}
