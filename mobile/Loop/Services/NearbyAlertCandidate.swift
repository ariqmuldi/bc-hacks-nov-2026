import Foundation

/// A business worth a nearby alert, with everything needed to post it while the app is in the background.
struct NearbyAlertCandidate: Codable, Hashable, Sendable, Identifiable {
    enum Reason: Codable, Hashable, Sendable {
        case rewardWaiting(rewardTitle: String)
        case closeToReward(stampsLeft: Int, rewardTitle: String)
        case offer(title: String, description: String)

        /// Lower numbers are monitored first when there are more candidates than regions.
        var priority: Int {
            switch self {
            case .rewardWaiting: 0
            case .closeToReward: 1
            case .offer: 2
            }
        }
    }

    let businessID: String
    let cardID: String
    let businessName: String
    let latitude: Double
    let longitude: Double
    let reason: Reason

    var id: String { businessID }

    var coordinate: Coordinate {
        Coordinate(latitude: latitude, longitude: longitude)
    }

    var notification: LocalNotification {
        let body: String
        switch reason {
        case .rewardWaiting(let rewardTitle):
            body = "Your \(rewardTitle.lowercased()) is waiting. Show your card at the counter."
        case .closeToReward(let stampsLeft, let rewardTitle):
            let stamps = stampsLeft == 1 ? "1 stamp" : "\(stampsLeft) stamps"
            body = "You're \(stamps) away from a \(rewardTitle.lowercased())."
        case .offer(let title, let description):
            body = "\(title): \(description)"
        }
        return LocalNotification(
            id: "nearby-\(businessID)",
            title: "You're near \(businessName)",
            body: body,
            link: .card(id: cardID),
            threadID: businessID)
    }
}
