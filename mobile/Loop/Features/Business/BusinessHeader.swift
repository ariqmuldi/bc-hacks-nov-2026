import SwiftUI

/// The top of a business page: brand artwork with the logo, name and tagline over it.
struct BusinessHeader: View {
    let business: BusinessSummary

    private var brand: Brand { business.brand }

    var body: some View {
        BusinessHeroArt(brand: brand)
            .frame(height: 190)
            .overlay(alignment: .bottomLeading) {
                HStack(alignment: .bottom, spacing: 12) {
                    BrandLogoView(brand: brand, size: 60, style: .onBrand)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(business.name)
                            .font(.title2.weight(.bold))
                            .foregroundStyle(brand.foreground)
                            .accessibilityAddTraits(.isHeader)
                        Text(business.tagline)
                            .font(.subheadline)
                            .foregroundStyle(brand.label)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(16)
            }
            .clipShape(.rect(cornerRadius: 22, style: .continuous))
    }
}

/// Open status, today's hours and how far away the business is.
struct BusinessStatusRow: View {
    let business: BusinessSummary

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            OpenStatusLabel(isOpenNow: business.isOpenNow, todayHours: business.todayHours)
            HStack(spacing: 14) {
                Label(business.category.displayName, systemImage: business.category.symbolName)
                if let distance = business.distanceMeters {
                    Label(distanceText(forMeters: distance), systemImage: "figure.walk")
                }
            }
            .foregroundStyle(.secondary)
            Label(memberText, systemImage: "person.2.fill")
                .foregroundStyle(.secondary)
        }
        .font(.subheadline)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// For example "240 m · 3 min walk".
    private func distanceText(forMeters meters: Double) -> String {
        "\(DistanceFormatting.text(forMeters: meters)) · \(DistanceFormatting.walkingText(forMeters: meters))"
    }

    private var memberText: String {
        business.memberCount == 1 ? "1 member" : "\(business.memberCount.formatted()) members"
    }
}

#Preview("Business header") {
    if let business = SampleData.businesses.first {
        VStack(spacing: 16) {
            BusinessHeader(business: business)
            BusinessStatusRow(business: business)
        }
        .padding()
    }
}
