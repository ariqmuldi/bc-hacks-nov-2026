import MapKit
import SwiftUI

/// Where the business is, with a small map and a button for walking directions.
struct BusinessLocationSection: View {
    let business: BusinessSummary

    @Environment(\.openURL) private var openURL

    var body: some View {
        GlassCard(title: "Location") {
            Map(
                initialPosition: .region(
                    MKCoordinateRegion(
                        center: business.coordinate.clLocationCoordinate,
                        latitudinalMeters: 500,
                        longitudinalMeters: 500)),
                interactionModes: []
            ) {
                Marker(business.name, coordinate: business.coordinate.clLocationCoordinate)
                    .tint(business.brand.background)
            }
            .frame(height: 160)
            .clipShape(.rect(cornerRadius: 16, style: .continuous))
            .allowsHitTesting(false)
            .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 2) {
                Text(business.address)
                    .font(.subheadline.weight(.medium))
                Text(business.city)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)

            Button {
                if let url = Self.directionsURL(for: business) {
                    openURL(url)
                }
            } label: {
                Label("Directions", systemImage: "arrow.triangle.turn.up.right.diamond.fill")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PillButtonStyle(height: 42))
        }
    }

    /// Opens Apple Maps with walking directions to the business.
    static func directionsURL(for business: BusinessSummary) -> URL? {
        var components = URLComponents(string: "https://maps.apple.com/")
        components?.queryItems = [
            URLQueryItem(name: "daddr", value: "\(business.latitude),\(business.longitude)"),
            URLQueryItem(name: "dirflg", value: "w"),
            URLQueryItem(name: "q", value: business.name),
        ]
        return components?.url
    }
}

#Preview("Location") {
    if let business = SampleData.businesses.first {
        BusinessLocationSection(business: business)
            .padding()
            .background(Color(.systemGroupedBackground))
    }
}
