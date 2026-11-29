import SwiftUI
import UIKit

/// A business's photo: the hero image from the server, a photo bundled with the app for the sample
/// businesses, or the brand colour with the monogram when there's neither. Fills whatever frame it's given.
struct PlacePhoto: View {
    let business: BusinessSummary

    var body: some View {
        Rectangle()
            .fill(business.brand.background.gradient)
            .overlay {
                if let url = business.brand.heroImageURL {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image {
                            image.resizable().scaledToFill()
                        } else {
                            fallback
                        }
                    }
                } else {
                    fallback
                }
            }
            .clipped()
            .accessibilityHidden(true)
    }

    @ViewBuilder
    private var fallback: some View {
        if let image = BundledPhoto.image(forSlug: business.slug) {
            Image(uiImage: image).resizable().scaledToFill()
        } else {
            Text(business.brand.logoText)
                .font(.system(.title2, design: .rounded, weight: .bold))
                .foregroundStyle(business.brand.foreground.opacity(0.85))
                .lineLimit(1)
                .minimumScaleFactor(0.3)
                .padding(6)
        }
    }
}

/// Photos bundled in the asset catalog for the sample businesses, named `photo-<slug>`.
enum BundledPhoto {
    static func image(forSlug slug: String) -> UIImage? {
        UIImage(named: "photo-\(slug)")
    }
}

#Preview("Place photos") {
    ScrollView(.horizontal) {
        HStack {
            ForEach(SampleData.businesses) { business in
                PlacePhoto(business: business)
                    .frame(width: 120, height: 120)
                    .clipShape(.rect(cornerRadius: 20, style: .continuous))
            }
        }
        .padding()
    }
}
