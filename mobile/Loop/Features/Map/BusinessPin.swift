import SwiftUI

/// A business's marker on the map: its logo on a pointer, with a dot when an offer is running.
struct BusinessPin: View {
    let business: BusinessSummary
    let isSelected: Bool

    var body: some View {
        VStack(spacing: -3) {
            BrandLogoView(brand: business.brand, size: 38)
                .overlay {
                    RoundedRectangle(cornerRadius: 38 * 0.26, style: .continuous)
                        .strokeBorder(.white, lineWidth: 2)
                }
                .overlay(alignment: .topTrailing) {
                    if business.activeOffer != nil {
                        Circle()
                            .fill(.tint)
                            .frame(width: 12, height: 12)
                            .overlay {
                                Circle()
                                    .strokeBorder(.white, lineWidth: 2)
                            }
                            .offset(x: 4, y: -4)
                    }
                }
            Image(systemName: "arrowtriangle.down.fill")
                .font(.system(size: 11))
                .foregroundStyle(.white)
        }
        .shadow(color: .black.opacity(0.25), radius: 3, y: 2)
        .scaleEffect(isSelected ? 1.25 : 1, anchor: .bottom)
        .animation(.spring(duration: 0.25, bounce: 0.4), value: isSelected)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(business.activeOffer == nil ? business.name : "\(business.name), offer available")
    }
}

#Preview("Pins") {
    HStack(spacing: 24) {
        ForEach(SampleData.businesses.prefix(4)) { business in
            BusinessPin(business: business, isSelected: business.id == SampleData.businesses.first?.id)
        }
    }
    .padding(40)
    .background(.gray.opacity(0.3))
}
