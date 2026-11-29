import Foundation

/// A card's invite link and what it pays out, as defined by `Card.referral` in docs/api.md.
struct CardReferral: Codable, Sendable, Hashable {
    let urlString: String
    /// Extra stamps the friend gets on top of the welcome stamp.
    let friendStamps: Int
    /// Stamps the friend's new card starts with (welcome plus bonus).
    let friendStartStamps: Int
    /// Stamps the caller gets once that friend makes a first in-person visit.
    let referrerStamps: Int
    /// Friends who got a card through this link.
    let friendsJoined: Int
    /// Friends whose first visit has paid the caller so far.
    let friendsRewarded: Int

    /// The link to share, or `nil` if the server sent something that isn't a web address.
    var url: URL? {
        guard let url = URL(string: urlString), let scheme = url.scheme?.lowercased(),
            scheme == "http" || scheme == "https"
        else { return nil }
        return url
    }

    private enum CodingKeys: String, CodingKey {
        case urlString = "url"
        case friendStamps
        case friendStartStamps
        case referrerStamps
        case friendsJoined
        case friendsRewarded
    }
}
