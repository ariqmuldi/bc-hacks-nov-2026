import SwiftUI

/// A business in a vertical list: logo, name, the essentials, and the user's progress if they've joined.
struct BusinessRow: View {
    let business: BusinessSummary

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            BrandLogoView(brand: business.brand, size: 54)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(business.name)
                        .font(.headline)
                        .lineLimit(1)
                    if business.isNew {
                        Text("NEW")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(.tint)
                            .padding(.horizontal, 5)
                            .padding(.vertical, 2)
                            .background(.tint.opacity(0.14), in: .capsule)
                    }
                }
                BusinessMetaLine(business: business)
                if let offer = business.activeOffer {
                    Label(offer.title, systemImage: offer.kind.symbolName)
                        .font(.footnote.weight(.medium))
                        .foregroundStyle(.tint)
                        .lineLimit(1)
                } else {
                    Text(business.program.summary)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 4)
            if let membership = business.membership {
                MembershipBadge(membership: membership, brand: business.brand)
            } else {
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

#Preview("Business rows") {
    List(SampleData.businesses) { business in
        BusinessRow(business: business)
    }
}
