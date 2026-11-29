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
        if let image = BundledPhoto.image(for: business) {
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
/// Photos bundled with the app, so places look real before businesses upload their own.
///
/// A place gets its own photo when one is named after its slug. Any other place, such as the web app's
/// demo businesses or one a teammate creates, gets a photo from its category, so the server's data
/// doesn't have to match the app's sample data.
enum BundledPhoto {
    static func image(for business: BusinessSummary) -> UIImage? {
        assetNames(forSlug: business.slug, category: business.category).lazy.compactMap { UIImage(named: $0) }.first
    }

    /// The photos to try, best first: the place's own, then one for its category.
    static func assetNames(forSlug slug: String, category: BusinessCategory) -> [String] {
        var names = ["photo-\(slug)"]
        if let photos = categoryPhotos[category], !photos.isEmpty {
            // The same place always gets the same photo, and different places tend to get different ones.
            let index = slug.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0x7fff_ffff } % photos.count
            names.append("photo-\(photos[index])")
        }
        return names
    }

    /// The bundled photos that suit each category. Categories without one fall back to the brand colour.
    private static let categoryPhotos: [BusinessCategory: [String]] = [
        .coffee: ["the-library-cafe"],
        .bubbleTea: ["tidewater-tea"],
        .bakery: ["rise-and-crumb-bakery"],
        .restaurant: ["noodle-theory", "dumpling-den", "slice-society", "taqueria-luz", "kiyomi-sushi"],
        .dessert: ["sugar-rush-gelato"],
        .retail: ["paper-lantern-books"],
    ]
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
