import SwiftUI

/// An offer with its description and when it ends.
struct OfferRow: View {
    let offer: Offer

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: offer.kind.symbolName)
                .font(.headline)
                .foregroundStyle(.tint)
                .frame(width: 40, height: 40)
                .background(.tint.opacity(0.14), in: .circle)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(offer.title)
                    .font(.subheadline.weight(.semibold))
                Text(offer.description)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                OfferEndText(endsAt: offer.endsAt)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

/// "Ends in 3 days", "Ended", or "No end date".
struct OfferEndText: View {
    let endsAt: Date?

    var body: some View {
        if let endsAt {
            if endsAt > .now {
                Text("Ends \(endsAt, format: .relative(presentation: .named))")
            } else {
                Text("Ended")
            }
        } else {
            Text("No end date")
        }
    }
}

#Preview("Offer rows") {
    List(SampleData.businesses.compactMap(\.activeOffer)) { offer in
        OfferRow(offer: offer)
    }
}
