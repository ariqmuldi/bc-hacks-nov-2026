import SwiftUI

/// One titled, horizontally scrolling shelf of the Discover feed.
struct FeedShelf: View {
    let section: FeedSection

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeader(title: section.title, subtitle: section.subtitle)
                .padding(.horizontal, 20)
            ScrollView(.horizontal) {
                LazyHStack(alignment: .top, spacing: 14) {
                    switch section.content {
                    case .cards(let cards):
                        ForEach(cards) { card in
                            NavigationLink(value: Route.card(id: card.id)) {
                                RewardProgressTile(card: card)
                            }
                            .buttonStyle(.plain)
                        }
                    case .businesses(let businesses):
                        ForEach(businesses) { business in
                            NavigationLink(value: Route.business(id: business.id)) {
                                BusinessTile(business: business)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(.horizontal, 20)
                .scrollTargetLayout()
            }
            .scrollIndicators(.hidden)
            .scrollTargetBehavior(.viewAligned)
        }
    }
}

#Preview("Feed shelves") {
    NavigationStack {
        ScrollView {
            VStack(spacing: 24) {
                ForEach(
                    FeedComposer.sections(
                        businesses: SampleData.businesses, cards: SampleData.cards, favoriteIDs: [])
                ) { section in
                    FeedShelf(section: section)
                }
            }
        }
    }
}
