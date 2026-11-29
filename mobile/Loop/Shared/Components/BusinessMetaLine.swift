import SwiftUI

/// "Coffee · 240 m · Open": the one-line facts under a business's name.
struct BusinessMetaLine: View {
    let business: BusinessSummary

    var body: some View {
        HStack(spacing: 4) {
            Text(business.category.displayName)
            if let distance = business.distanceMeters {
                Text("·")
                    .accessibilityHidden(true)
                Text(DistanceFormatting.text(forMeters: distance))
            }
            if let isOpenNow = business.isOpenNow {
                Text("·")
                    .accessibilityHidden(true)
                Text(isOpenNow ? "Open" : "Closed")
                    .foregroundStyle(isOpenNow ? Color.green : Color.secondary)
            }
        }
        .font(.subheadline)
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .accessibilityElement(children: .combine)
    }
}

#Preview("Meta line") {
    VStack(alignment: .leading, spacing: 8) {
        ForEach(SampleData.businesses.prefix(4)) { business in
            BusinessMetaLine(business: business)
        }
    }
    .padding()
}
