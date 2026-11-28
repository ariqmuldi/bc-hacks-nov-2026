import SwiftUI

/// The card that slides up when a pin is selected. Tapping it opens the business page.
struct MapPreviewCard: View {
    let business: BusinessSummary

    var body: some View {
        NavigationLink(value: Route.business(id: business.id)) {
            BusinessRow(business: business)
                .padding(14)
                .background(.regularMaterial, in: .rect(cornerRadius: 20, style: .continuous))
                .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
    }
}

#Preview("Map preview card") {
    NavigationStack {
        if let business = SampleData.businesses.first {
            MapPreviewCard(business: business)
        }
    }
}
