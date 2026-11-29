import Foundation

/// One circle worth watching for a nearby alert, with everything needed to act on it while the
/// app is in the background.
///
/// A business the user has a card for gets one circle around the shop. A nearby promotion gets
/// one circle per spot the business picked on the map.
struct NearbyAlertCandidate: Codable, Hashable, Sendable, Identifiable {
    enum Reason: Codable, Hashable, Sendable {
        case rewardWaiting(rewardTitle: String)
        case closeToReward(stampsLeft: Int, rewardTitle: String)
        case offer(title: String, description: String)
        /// A spot of a nearby promotion. The server decides what, if anything, to show.
        case promotion(promotionID: String, activeHours: NearbyPromotion.ActiveHours?)

        /// Whether the phone's own quiet hours apply. A promotion's business sets its own quiet
        /// hours in its own time zone, and the server applies them.
        var followsPhoneQuietHours: Bool {
            if case .promotion = self { false } else { true }
        }

        /// Lower numbers are monitored first when there are more candidates than regions.
        var priority: Int {
            switch self {
            case .rewardWaiting: 0
            case .promotion: 1
            case .closeToReward: 2
            case .offer: 3
            }
        }
    }

    /// Roughly a two-minute walk around a business.
    static let businessRadiusMeters: Double = 150

    /// The identifier iOS watches the circle under.
    let regionID: String
    let businessID: String
    let cardID: String
    let businessName: String
    let latitude: Double
    let longitude: Double
    let radiusMeters: Double
    let reason: Reason

    var id: String { regionID }

    var coordinate: Coordinate {
        Coordinate(latitude: latitude, longitude: longitude)
    }

    /// Whether two candidates describe the same circle on the map.
    func hasSameRegion(as other: NearbyAlertCandidate) -> Bool {
        latitude == other.latitude && longitude == other.longitude && radiusMeters == other.radiusMeters
    }

    /// The identifier for one spot of a nearby promotion.
    static func promotionRegionID(promotionID: String, spotID: String) -> String {
        "promotion:\(promotionID):\(spotID)"
    }

    /// The alert to post on entry, worked out on the device. `nil` for a promotion, whose text
    /// comes from the server.
    var notification: LocalNotification? {
        let body: String
        switch reason {
        case .rewardWaiting(let rewardTitle):
            body = "Your \(rewardTitle.lowercased()) is waiting. Show your card at the counter."
        case .closeToReward(let stampsLeft, let rewardTitle):
            let stamps = stampsLeft == 1 ? "1 stamp" : "\(stampsLeft) stamps"
            body = "You're \(stamps) away from a \(rewardTitle.lowercased())."
        case .offer(let title, let description):
            body = "\(title): \(description)"
        case .promotion:
            return nil
        }
        return LocalNotification(
            id: "nearby-\(businessID)",
            title: "You're near \(businessName)",
            body: body,
            link: .card(id: cardID),
            threadID: businessID)
    }
}

// MARK: - Decoding

extension NearbyAlertCandidate {
    private enum CodingKeys: String, CodingKey {
        case regionID
        case businessID
        case cardID
        case businessName
        case latitude
        case longitude
        case radiusMeters
        case reason
    }

    /// Candidates saved by an older version of the app were all businesses watched under their
    /// own id with a fixed radius, and have no `regionID` or `radiusMeters`.
    init(from decoder: any Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        businessID = try container.decode(String.self, forKey: .businessID)
        regionID = try container.decodeIfPresent(String.self, forKey: .regionID) ?? businessID
        cardID = try container.decode(String.self, forKey: .cardID)
        businessName = try container.decode(String.self, forKey: .businessName)
        latitude = try container.decode(Double.self, forKey: .latitude)
        longitude = try container.decode(Double.self, forKey: .longitude)
        radiusMeters =
            try container.decodeIfPresent(Double.self, forKey: .radiusMeters) ?? Self.businessRadiusMeters
        reason = try container.decode(Reason.self, forKey: .reason)
    }
}
