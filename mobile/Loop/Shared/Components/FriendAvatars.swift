import SwiftUI

/// A friend's round avatar with a white ring.
struct FriendAvatar: View {
    let friend: Friend
    var size: CGFloat = 24
    var ringWidth: CGFloat = 2

    var body: some View {
        Image(friend.avatarName)
            .resizable()
            .scaledToFill()
            .frame(width: size, height: size)
            .clipShape(Circle())
            .overlay(Circle().strokeBorder(.white.opacity(0.92), lineWidth: ringWidth))
            .accessibilityHidden(true)
    }
}

/// Up to five friends gathered around the most recent one, like an invitation's guest list.
struct FriendCluster: View {
    let friends: [Friend]

    /// Positions within a 132×40 box. The first friend sits in the middle and is drawn last, on top.
    private static let spots: [(x: CGFloat, y: CGFloat, size: CGFloat)] = [
        (49, 4, 34), (22, 0, 24), (86, 0, 24), (2, 18, 20), (110, 18, 20),
    ]
    private static let drawOrder = [3, 4, 1, 2, 0]

    var body: some View {
        ZStack(alignment: .topLeading) {
            ForEach(Self.drawOrder.filter { $0 < friends.count }, id: \.self) { index in
                let spot = Self.spots[index]
                FriendAvatar(friend: friends[index], size: spot.size)
                    .shadow(color: .black.opacity(0.3), radius: 4, y: 2)
                    .offset(x: spot.x, y: spot.y)
            }
        }
        .frame(width: 132, height: 40, alignment: .topLeading)
        .accessibilityHidden(true)
    }
}

/// Friends' avatars overlapping in a row, for list rows.
struct FriendStack: View {
    let friends: [Friend]
    var size: CGFloat = 24
    var limit = 3

    var body: some View {
        HStack(spacing: -size / 3) {
            ForEach(friends.prefix(limit)) { friend in
                FriendAvatar(friend: friend, size: size)
            }
        }
        .accessibilityHidden(true)
    }
}

#Preview("Friend avatars") {
    VStack(spacing: 24) {
        FriendCluster(friends: SampleSocial.friends)
        FriendCluster(friends: Array(SampleSocial.friends.prefix(2)))
        FriendStack(friends: SampleSocial.friends)
    }
    .padding(40)
    .background(.brown)
}
