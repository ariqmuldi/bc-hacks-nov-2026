import SwiftUI

/// Every place nearby, nearest first, with what you get and which friends have been.
struct NearbySection: View {
    @Environment(AppModel.self) private var app
    let businesses: [BusinessSummary]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text("Near you")
                    .font(.title3.weight(.medium))
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Map") {
                    app.router.selectedTab = .map
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 2)

            VStack(spacing: 0) {
                ForEach(businesses) { business in
                    NavigationLink(value: Route.business(id: business.id)) {
                        NearbyPlaceRow(business: business, friends: app.friends(visiting: business))
                    }
                    .buttonStyle(.plain)
                    if business.id != businesses.last?.id {
                        Divider()
                            .padding(.leading, 60)
                    }
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 2)
            .glassSurface(in: .rect(cornerRadius: 24, style: .continuous))
        }
    }
}

/// A place in the nearby list.
struct NearbyPlaceRow: View {
    let business: BusinessSummary
    var friends: [Friend] = []

    var body: some View {
        HStack(spacing: 12) {
            PlacePhoto(business: business)
                .frame(width: 48, height: 48)
                .clipShape(.rect(cornerRadius: 13, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(business.name)
                    .font(.callout.weight(.medium))
                    .lineLimit(1)
                Text(dealText)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 8)
            if !friends.isEmpty {
                FriendStack(friends: friends)
            }
        }
        .padding(.vertical, 9)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
        .accessibilityValue(FriendsSummary.text(for: friends) ?? "")
    }

    /// The offer running now, or the program when there isn't one.
    private var dealText: String {
        if let offer = business.activeOffer {
            return offer.title
        }
        return business.program.summary
    }
}

/// The reward that's ready to use, with a way to pass it to a friend.
struct ReadyRewardRow: View {
    let card: LoyaltyCard

    var body: some View {
        let reward = card.rewards.first?.title ?? card.business.program.rewardTitle
        HStack(spacing: 10) {
            PlacePhoto(business: card.business)
                .frame(width: 44, height: 44)
                .clipShape(.rect(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(reward)
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)
                Text("Ready at \(card.business.name)")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 4)
            ShareLink(
                item: "I've got a \(reward.lowercased()) waiting at \(card.business.name). It's yours if you want it.",
                subject: Text(reward)
            ) {
                Text("Gift")
            }
            .buttonStyle(PillButtonStyle())
            NavigationLink(value: Route.card(id: card.id)) {
                Text("Show code")
            }
            .buttonStyle(PillButtonStyle(isProminent: true))
        }
        .padding(8)
        .glassSurface(in: .rect(cornerRadius: 22, style: .continuous))
    }
}

/// Invite a friend so you both get a stamp.
struct InviteRow: View {
    var body: some View {
        ShareLink(
            item: "Join me on Loop, the app for free stuff at local spots. We both get a free stamp.",
            subject: Text("Join me on Loop")
        ) {
            HStack(spacing: 12) {
                FriendStack(friends: Array(SampleSocial.friends.suffix(3)), size: 28)
                Text("Invite a friend and you both get a free stamp")
                    .font(.subheadline)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(.primary)
                Spacer(minLength: 4)
                Text("Invite")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color(.systemBackground))
                    .padding(.horizontal, 13)
                    .frame(height: 32)
                    .background(Color(.label), in: Capsule())
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .glassSurface(in: .rect(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

#Preview("Nearby") {
    NavigationStack {
        ScrollView {
            NearbySection(businesses: SampleData.businesses)
                .padding()
        }
        .background(.orange.opacity(0.2))
    }
    .environment(AppModel.preview(source: .sample))
}
