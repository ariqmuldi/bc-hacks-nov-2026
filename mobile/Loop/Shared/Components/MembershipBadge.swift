import SwiftUI

/// Shows the user's progress at a business they've joined: "7/10", or a gift when a reward is ready.
struct MembershipBadge: View {
    let membership: MembershipSummary
    let brand: Brand

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: membership.rewardsAvailable > 0 ? "gift.fill" : brand.stampIcon.symbolName)
                .imageScale(.small)
            Text(membership.rewardsAvailable > 0 ? "Ready" : "\(membership.stamps)/\(membership.stampsRequired)")
                .monospacedDigit()
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(brand.foreground)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(brand.background, in: .capsule)
        .overlay {
            Capsule()
                .strokeBorder(.primary.opacity(0.08), lineWidth: 1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(
            membership.rewardsAvailable > 0
                ? "Reward ready"
                : "\(membership.stamps) of \(membership.stampsRequired) stamps")
    }
}

#Preview("Membership badges") {
    HStack {
        ForEach(SampleData.businesses.filter(\.isMember)) { business in
            if let membership = business.membership {
                MembershipBadge(membership: membership, brand: business.brand)
            }
        }
    }
    .padding()
}
