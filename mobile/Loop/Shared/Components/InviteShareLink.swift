import SwiftUI

/// Opens the share sheet with a card's invite link and a short note. Shows nothing when the card
/// has no link that can be shared, so a caller never offers an invite that leads nowhere.
struct InviteShareLink<Label: View>: View {
    let card: LoyaltyCard
    @ViewBuilder let label: Label

    var body: some View {
        if let referral = card.shareableReferral, let url = referral.url {
            let businessName = card.business.name
            ShareLink(
                item: url,
                subject: Text(ReferralCopy.shareSubject(businessName: businessName)),
                message: Text(ReferralCopy.shareMessage(for: referral, businessName: businessName))
            ) {
                label
            }
            .accessibilityHint("Shares your invite link to \(businessName)")
        }
    }
}

#Preview("Invite share link") {
    VStack(spacing: 16) {
        ForEach(SampleData.cards) { card in
            InviteShareLink(card: card) {
                Label("Invite a friend to \(card.business.name)", systemImage: "square.and.arrow.up")
            }
        }
    }
    .padding()
}
