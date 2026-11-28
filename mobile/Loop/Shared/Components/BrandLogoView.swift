import SwiftUI

/// A business's logo: its image when it has one, otherwise its monogram on the brand color.
struct BrandLogoView: View {
    enum Style {
        /// A tile filled with the brand color, for use on neutral backgrounds.
        case tile
        /// A translucent tile, for use on top of the brand color.
        case onBrand
    }

    let brand: Brand
    var size: CGFloat = 52
    var style: Style = .tile

    var body: some View {
        ZStack {
            Rectangle()
                .fill(style == .tile ? AnyShapeStyle(brand.background) : AnyShapeStyle(brand.foreground.opacity(0.14)))
            if let url = brand.logoURL {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image
                            .resizable()
                            .scaledToFill()
                    } else {
                        monogram
                    }
                }
            } else {
                monogram
            }
        }
        .frame(width: size, height: size)
        .clipShape(.rect(cornerRadius: size * 0.26, style: .continuous))
        .overlay {
            if style == .tile {
                RoundedRectangle(cornerRadius: size * 0.26, style: .continuous)
                    .strokeBorder(.primary.opacity(0.08), lineWidth: 1)
            }
        }
        .accessibilityHidden(true)
    }

    private var monogram: some View {
        Text(brand.logoText)
            .font(.system(size: size * (brand.logoText.count > 2 ? 0.3 : 0.38), weight: .bold, design: .rounded))
            .foregroundStyle(brand.foreground)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .padding(.horizontal, size * 0.08)
    }
}

#Preview("Logos") {
    HStack(spacing: 12) {
        ForEach(SampleData.businesses.prefix(5)) { business in
            BrandLogoView(brand: business.brand)
        }
    }
    .padding()
}
