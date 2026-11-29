import Testing
import UIKit

@testable import Loop

struct BundledPhotoTests {
    @Test func triesThePlacesOwnPhotoFirst() {
        let names = BundledPhoto.assetNames(forSlug: "tidewater-tea", category: .bubbleTea)
        #expect(names.first == "photo-tidewater-tea")
    }

    @Test func fallsBackToAPhotoForTheCategory() {
        #expect(BundledPhoto.assetNames(forSlug: "grindstone", category: .coffee).last == "photo-the-library-cafe")
        // No bundled photo suits a barber yet, so only the place's own name is tried.
        #expect(BundledPhoto.assetNames(forSlug: "fade-lab", category: .barber) == ["photo-fade-lab"])
    }

    @Test func aPlaceAlwaysGetsTheSamePhoto() {
        let first = BundledPhoto.assetNames(forSlug: "pho-real", category: .restaurant)
        let second = BundledPhoto.assetNames(forSlug: "pho-real", category: .restaurant)
        #expect(first == second)
    }

    /// The web app's demo businesses (web/src/lib/db/seed-data.ts) use their own slugs, which is what the app
    /// sees when it's connected to a local server instead of showing sample data.
    @Test(arguments: [
        ("the-library-cafe", BusinessCategory.coffee),
        ("tidewater-tea", .bubbleTea),
        ("rise-and-crumb", .bakery),
        ("noodle-theory", .restaurant),
        ("sugar-pine", .dessert),
        ("paper-crane", .retail),
        ("grindstone", .coffee),
        ("matcha-hour", .dessert),
    ])
    func theWebDemoBusinessesHavePhotos(slug: String, category: BusinessCategory) {
        let names = BundledPhoto.assetNames(forSlug: slug, category: category)
        #expect(names.contains { UIImage(named: $0) != nil })
    }

    @Test func everyCategoryPhotoIsInTheAssetCatalog() {
        for category in BusinessCategory.allCases {
            let names = BundledPhoto.assetNames(forSlug: "no-such-place", category: category).dropFirst()
            for name in names {
                #expect(UIImage(named: name) != nil, "Missing \(name)")
            }
        }
    }
}
