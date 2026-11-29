import SwiftUI

/// Picks which place to invite a friend to: every card with an invite link, each one shareable.
struct InviteFriendsSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let cards = app.invitableCards

        NavigationStack {
            Group {
                if cards.isEmpty {
                    ContentUnavailableView(
                        "No invites right now",
                        systemImage: "person.2",
                        description: Text("None of your places are giving out invite links at the moment."))
                } else {
                    List {
                        Section {
                            ForEach(cards) { card in
                                InviteCardRow(card: card)
                            }
                        } footer: {
                            Text("Only friends who are new to a place count.")
                        }
                    }
                }
            }
            .navigationTitle("Invite a friend")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
            .dataSourceBanner()
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }
}

/// One place in the sheet. The whole row shares that card's invite.
private struct InviteCardRow: View {
    let card: LoyaltyCard

    var body: some View {
        if let referral = card.shareableReferral {
            InviteShareLink(card: card) {
                HStack(spacing: 12) {
                    BrandLogoView(brand: card.business.brand, size: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(card.business.name)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)
                        Text(ReferralCopy.offer(for: referral, businessName: card.business.name))
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        if let progress = ReferralCopy.progress(for: referral) {
                            Text(progress)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 8)
                    Image(systemName: "square.and.arrow.up")
                        .font(.body.weight(.medium))
                        .foregroundStyle(.tint)
                        .accessibilityHidden(true)
                }
                .padding(.vertical, 4)
                .contentShape(.rect)
                .accessibilityElement(children: .combine)
            }
        }
    }
}

#Preview("Invite a friend sheet") {
    Color.clear
        .sheet(isPresented: .constant(true)) {
            InviteFriendsSheet()
        }
        .environment(AppModel.preview(source: .sample))
}

#Preview("Invite a friend sheet, nothing to share") {
    Color.clear
        .sheet(isPresented: .constant(true)) {
            InviteFriendsSheet()
        }
        .environment(AppModel.preview(hasCards: false))
}
