import Foundation

@testable import Loop

/// Small builders for the values tests need, so each test only spells out what it cares about.
enum TestData {
    /// A fixed moment: Wednesday 25 November 2026, 20:00 UTC (noon in Vancouver).
    static let now = Date(timeIntervalSince1970: 1_795_636_800)
    static let day: TimeInterval = 86_400

    static var vancouverCalendar: Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Vancouver") ?? .gmt
        calendar.locale = canadianLocale
        return calendar
    }

    static let canadianLocale = Locale(identifier: "en_CA")
    static let americanLocale = Locale(identifier: "en_US")

    /// A date at the given local time on `now`'s day in Vancouver.
    static func vancouverTime(hour: Int, minute: Int = 0, dayOffset: Int = 0) -> Date {
        let calendar = vancouverCalendar
        let startOfDay = calendar.startOfDay(for: now)
        let shifted = calendar.date(byAdding: .day, value: dayOffset, to: startOfDay) ?? startOfDay
        return calendar.date(bySettingHour: hour, minute: minute, second: 0, of: shifted) ?? shifted
    }

    static func brand(stampIcon: StampIcon = .cup) -> Brand {
        Brand(
            backgroundColor: "#1F3A2E",
            foregroundColor: "#FFFFFF",
            labelColor: "#B9D1C4",
            accentColor: "#E8B04A",
            stampIcon: stampIcon,
            logoText: "TC",
            logoURLString: nil,
            heroImageURLString: nil)
    }

    static func offer(id: String = "off_1", kind: Offer.Kind = .doubleStamps, title: String = "Double stamps") -> Offer
    {
        Offer(
            id: id, kind: kind, title: title, description: "Earn 2 stamps per visit.",
            endsAt: now.addingTimeInterval(3 * day))
    }

    static func business(
        id: String = "biz_1",
        name: String = "Test Café",
        category: BusinessCategory = .coffee,
        latitude: Double = 49.2664,
        longitude: Double = -123.25,
        distanceMeters: Double? = nil,
        isOpenNow: Bool? = true,
        activeOffer: Offer? = nil,
        memberCount: Int = 10,
        isNew: Bool = false,
        membership: MembershipSummary? = nil,
        stampsRequired: Int = 10,
        rewardTitle: String = "Free coffee",
        rewardValueCents: Int = 500
    ) -> BusinessSummary {
        BusinessSummary(
            id: id,
            slug: id.replacingOccurrences(of: "_", with: "-"),
            name: name,
            category: category,
            tagline: "A place to test things",
            address: "1 Test Street",
            city: "Vancouver, BC",
            latitude: latitude,
            longitude: longitude,
            distanceMeters: distanceMeters,
            isOpenNow: isOpenNow,
            todayHours: isOpenNow == nil ? nil : "7:00 AM – 6:00 PM",
            brand: brand(),
            program: LoyaltyProgram(
                id: "prg_\(id)",
                name: "Test card",
                summary: "Buy \(stampsRequired - 1), get one free",
                stampsRequired: stampsRequired,
                rewardTitle: rewardTitle,
                rewardValueCents: rewardValueCents),
            activeOffer: activeOffer,
            memberCount: memberCount,
            isNew: isNew,
            membership: membership)
    }

    static func reward(id: String = "rwd_1", title: String = "Free coffee") -> Reward {
        Reward(
            id: id, title: title, valueCents: 500, earnedAt: now.addingTimeInterval(-day),
            expiresAt: now.addingTimeInterval(30 * day))
    }

    static func card(
        id: String = "crd_1",
        business: BusinessSummary = business(),
        stamps: Int = 3,
        rewards: [Reward] = [],
        lifetimeVisits: Int = 5,
        joinedAt: Date = now.addingTimeInterval(-60 * day),
        marketingOptIn: Bool = true,
        activeOffer: Offer? = nil,
        nearbyPromotions: [NearbyPromotion] = [],
        referral: CardReferral? = nil
    ) -> LoyaltyCard {
        LoyaltyCard(
            id: id,
            businessID: business.id,
            business: business,
            stamps: stamps,
            stampsRequired: business.program.stampsRequired,
            rewardsAvailable: rewards.count,
            rewards: rewards,
            lifetimeVisits: lifetimeVisits,
            totalSavedCents: 0,
            joinedAt: joinedAt,
            lastVisitAt: now.addingTimeInterval(-2 * day),
            marketingOptIn: marketingOptIn,
            scanCode: "LP-TEST-\(id.suffix(4).uppercased())",
            latestMessage: nil,
            activeOffer: activeOffer,
            walletPassAvailable: false,
            webCardURLString: "http://localhost:3000/c/act_\(id)",
            nearbyPromotions: nearbyPromotions,
            referral: referral)
    }

    static func spot(
        id: String = "s1", latitude: Double = 49.2667, longitude: Double = -123.255, radiusMeters: Double = 200
    ) -> NearbyPromotion.Spot {
        NearbyPromotion.Spot(id: id, latitude: latitude, longitude: longitude, radiusMeters: radiusMeters)
    }

    static func nearbyPromotion(
        id: String = "cmp_1",
        spots: [NearbyPromotion.Spot] = [spot()],
        activeHours: NearbyPromotion.ActiveHours? = nil
    ) -> NearbyPromotion {
        NearbyPromotion(id: id, spots: spots, activeHours: activeHours)
    }

    /// Weekday afternoons in Vancouver unless told otherwise.
    static func activeHours(
        weekdays: [Int] = [1, 2, 3, 4, 5], startHour: Int = 14, endHour: Int = 18,
        timeZone: String = "America/Vancouver"
    ) -> NearbyPromotion.ActiveHours {
        NearbyPromotion.ActiveHours(weekdays: weekdays, startHour: startHour, endHour: endHour, timeZone: timeZone)
    }

    static func referral(
        urlString: String = "http://localhost:3000/r/K7QX2MPA",
        friendStamps: Int = 1,
        friendStartStamps: Int = 2,
        referrerStamps: Int = 1,
        friendsJoined: Int = 0,
        friendsRewarded: Int = 0
    ) -> CardReferral {
        CardReferral(
            urlString: urlString,
            friendStamps: friendStamps,
            friendStartStamps: friendStartStamps,
            referrerStamps: referrerStamps,
            friendsJoined: friendsJoined,
            friendsRewarded: friendsRewarded)
    }

    static func message(
        id: String = "msg_1",
        cardID: String = "crd_1",
        businessID: String = "biz_1",
        kind: LoopMessage.Kind = .transactional,
        sentAt: Date = now,
        shownAsNearbyAlert: Bool = false
    ) -> LoopMessage {
        LoopMessage(
            id: id,
            cardID: cardID,
            businessID: businessID,
            businessName: "Test Café",
            kind: kind,
            body: "Message \(id)",
            sentAt: sentAt,
            offer: nil,
            shownAsNearbyAlert: shownAsNearbyAlert)
    }

    /// Decodes one of the bundled fixture files exactly as written, without shifting its dates.
    static func decodeFixture<Value: Decodable>(_ name: String, as type: Value.Type = Value.self) throws -> Value {
        try LoopJSON.makeDecoder().decode(Value.self, from: SampleFixtures.data(named: name))
    }

    static func decode<Value: Decodable>(_ json: String, as type: Value.Type = Value.self) throws -> Value {
        try LoopJSON.makeDecoder().decode(Value.self, from: Data(json.utf8))
    }
}
