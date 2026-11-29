import SwiftUI

/// Invite a friend to one of the user's places with that card's invite link. With one card that can
/// invite it shares straight away; with several it asks which place first. Callers hide it when no
/// card can invite, so it never promises a bonus that doesn't exist.
struct InviteRow: View {
    /// The user's cards with a shareable invite link.
    let cards: [LoyaltyCard]
    /// Faces to show beside the text. Only ever sample friends with sample data.
    var friends: [Friend] = []
    @State private var isChoosingPlace = false

    var body: some View {
        // Callers pass only cards that can invite; filter again so a stray card never shows a dead row.
        let invitable = cards.filter { $0.shareableReferral != nil }

        if invitable.count == 1, let card = invitable.first, let referral = card.shareableReferral {
            InviteShareLink(card: card) {
                InviteRowLabel(
                    title: ReferralCopy.headline(businessName: card.business.name),
                    subtitle: ReferralCopy.offer(for: referral, businessName: card.business.name),
                    friends: friends)
            }
            .buttonStyle(.plain)
        } else if !invitable.isEmpty {
            Button {
                isChoosingPlace = true
            } label: {
                InviteRowLabel(
                    title: ReferralCopy.rowTitle(businessNames: invitable.map(\.business.name)),
                    subtitle: ReferralCopy.rowSubtitle(
                        forCardCount: invitable.count,
                        friendBonusCardCount: invitable.count(where: { ($0.shareableReferral?.friendStamps ?? 0) > 0 })),
                    friends: friends)
            }
            .buttonStyle(.plain)
            .accessibilityHint("Choose a place to share an invite to")
            .sheet(isPresented: $isChoosingPlace) {
                InviteFriendsSheet()
            }
        }
    }
}

/// The row's look: faces or an icon, two lines of text, and an "Invite" pill.
private struct InviteRowLabel: View {
    let title: String
    let subtitle: String
    let friends: [Friend]

    var body: some View {
        HStack(spacing: 12) {
            if friends.isEmpty {
                Image(systemName: "person.2.fill")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(width: 34, height: 34)
                    .background(Color(.tertiarySystemFill), in: .circle)
                    .accessibilityHidden(true)
            } else {
                FriendStack(friends: friends, size: 30)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.primary)
                Text(subtitle)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            .multilineTextAlignment(.leading)
            .lineLimit(2)
            Spacer(minLength: 4)
            Text("Invite")
                .font(.footnote.weight(.medium))
                .foregroundStyle(Color(.systemBackground))
                .padding(.horizontal, 13)
                .frame(height: 32)
                .background(Color(.label), in: Capsule())
                .accessibilityHidden(true)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .contentShape(.rect)
        .glassSurface(in: .rect(cornerRadius: 22, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

#Preview("Invite row") {
    let app = AppModel.preview(source: .sample)
    return VStack(spacing: 12) {
        InviteRow(cards: app.invitableCards, friends: app.inviteRowFriends)
        InviteRow(cards: Array(app.invitableCards.prefix(1)))
    }
    .padding(20)
    .background(.orange.opacity(0.15))
    .environment(app)
}
