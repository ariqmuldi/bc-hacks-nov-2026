import SwiftUI

/// A brand-colored backdrop with the business's stamp icon as a watermark.
/// Stands in for a photo when the business hasn't uploaded one.
struct BusinessHeroArt: View {
    let brand: Brand

    var body: some View {
        ZStack {
            Rectangle()
                .fill(brand.background.gradient)
            if let url = brand.heroImageURL {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        image
                            .resizable()
                            .scaledToFill()
                    } else {
                        watermark
                    }
                }
            } else {
                watermark
            }
        }
        .clipped()
        .accessibilityHidden(true)
    }

    private var watermark: some View {
        GeometryReader { proxy in
            let size = proxy.size.height * 0.95
            ZStack {
                Image(systemName: brand.stampIcon.symbolName)
                    .resizable()
                    .scaledToFit()
                    .frame(width: size, height: size)
                    .rotationEffect(.degrees(-14))
                    .position(x: proxy.size.width - size * 0.42, y: proxy.size.height * 0.62)
                Image(systemName: brand.stampIcon.symbolName)
                    .resizable()
                    .scaledToFit()
                    .frame(width: size * 0.42, height: size * 0.42)
                    .rotationEffect(.degrees(12))
                    .position(x: proxy.size.width - size * 1.12, y: proxy.size.height * 0.22)
            }
            .foregroundStyle(brand.foreground.opacity(0.13))
        }
    }
}

#Preview("Hero art") {
    VStack(spacing: 12) {
        ForEach(SampleData.businesses.prefix(4)) { business in
            BusinessHeroArt(brand: business.brand)
                .frame(height: 110)
                .clipShape(.rect(cornerRadius: 18))
        }
    }
    .padding()
}
