import SwiftUI

/// On the card screen: what a friend and the user each get, how the link has done, and a share button.
struct InviteFriendSection: View {
    let card: LoyaltyCard
    let referral: CardReferral

    var body: some View {
        let businessName = card.business.name

        SectionCard {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "person.2.fill")
                    .font(.subheadline)
                    .foregroundStyle(.tint)
                    .frame(width: 36, height: 36)
                    .background(.tint.opacity(0.14), in: .circle)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 4) {
                    Text(ReferralCopy.headline(businessName: businessName))
                        .font(.headline)
                        .accessibilityAddTraits(.isHeader)
                    Text(ReferralCopy.offer(for: referral, businessName: businessName))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    if let progress = ReferralCopy.progress(for: referral) {
                        Label(progress, systemImage: "checkmark.circle.fill")
                            .font(.footnote.weight(.medium))
                            .foregroundStyle(.secondary)
                            .padding(.top, 2)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }

            InviteShareLink(card: card) {
                Label("Share invite link", systemImage: "square.and.arrow.up")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity, minHeight: 30)
            }
            .buttonStyle(.borderedProminent)

            Text(ReferralCopy.fineprint(businessName: businessName))
                .font(.caption)
                .foregroundStyle(.secondary)
        }
    }
}

#Preview("Invite a friend") {
    ScrollView {
        VStack(spacing: 18) {
            ForEach(SampleData.cards) { card in
                if let referral = card.shareableReferral {
                    InviteFriendSection(card: card, referral: referral)
                }
            }
        }
        .padding(16)
    }
    .background(Color(.systemGroupedBackground))
}
