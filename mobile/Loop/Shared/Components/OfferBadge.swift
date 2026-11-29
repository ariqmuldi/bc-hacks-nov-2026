import SwiftUI

/// A small capsule that flags an offer on a business tile or card.
struct OfferBadge: View {
    let offer: Offer
    /// The brand to color the badge with. Without one the badge uses the app's accent color.
    var brand: Brand?

    var body: some View {
        Label(offer.title, systemImage: offer.kind.symbolName)
            .font(.caption.weight(.semibold))
            .lineLimit(1)
            .foregroundStyle(brand?.onAccent ?? .white)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(brand?.accent ?? .accentColor, in: .capsule)
            .accessibilityLabel("Offer: \(offer.title)")
    }
}

#Preview("Offer badges") {
    VStack(spacing: 12) {
        ForEach(SampleData.businesses.compactMap(\.activeOffer)) { offer in
            OfferBadge(offer: offer)
        }
    }
    .padding()
}
