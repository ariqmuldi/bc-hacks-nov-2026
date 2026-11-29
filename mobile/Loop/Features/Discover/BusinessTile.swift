import SwiftUI

/// A business on a Discover shelf: brand artwork on top, the essentials underneath.
struct BusinessTile: View {
    let business: BusinessSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            BusinessHeroArt(brand: business.brand)
                .frame(height: 122)
                .overlay(alignment: .topLeading) {
                    if let offer = business.activeOffer {
                        OfferBadge(offer: offer, brand: business.brand)
                            .padding(10)
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    BrandLogoView(brand: business.brand, size: 44, style: .onBrand)
                        .padding(10)
                }
                .overlay(alignment: .bottomTrailing) {
                    if let membership = business.membership {
                        MembershipBadge(membership: membership, brand: business.brand)
                            .padding(10)
                    }
                }
                .clipShape(.rect(cornerRadius: 18, style: .continuous))

            VStack(alignment: .leading, spacing: 3) {
                Text(business.name)
                    .font(.headline)
                    .lineLimit(1)
                BusinessMetaLine(business: business)
                Text(business.program.summary)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(2, reservesSpace: true)
                    .multilineTextAlignment(.leading)
            }
        }
        .frame(width: 252, alignment: .leading)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

#Preview("Business tiles") {
    ScrollView(.horizontal) {
        HStack(alignment: .top, spacing: 14) {
            ForEach(SampleData.businesses.prefix(4)) { business in
                BusinessTile(business: business)
            }
        }
        .padding()
    }
}
