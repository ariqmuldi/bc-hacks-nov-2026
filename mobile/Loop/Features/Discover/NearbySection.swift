import SwiftUI

/// Every place nearby, nearest first, as a grid of photos that can be narrowed to one category.
struct NearbySection: View {
    @Environment(AppModel.self) private var app
    let businesses: [BusinessSummary]
    @State private var category: BusinessCategory?

    private let columns = [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("Near you")
                    .font(.title3.weight(.medium))
                    .accessibilityAddTraits(.isHeader)
                Spacer()
                Button("Map") {
                    app.router.selectedTab = .map
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
            .padding(.horizontal, 2)

            CategoryChips(categories: FeedComposer.categories(in: businesses), selection: $category)
                .padding(.bottom, 2)

            LazyVGrid(columns: columns, alignment: .leading, spacing: 18) {
                ForEach(shown) { business in
                    NavigationLink(value: Route.business(id: business.id)) {
                        NearbyTile(business: business, friends: app.friends(visiting: business))
                    }
                    .buttonStyle(.plain)
                }
            }
            .animation(.snappy(duration: 0.3), value: category)
        }
    }
}

extension NearbySection {
    /// The places in the chosen category, nearest first.
    fileprivate var shown: [BusinessSummary] {
        FeedComposer.results(businesses: businesses, filter: DiscoverFilter(category: category), favoriteIDs: [])
    }
}

/// A place in the nearby grid: its photo, with friends who've been tucked into the corner.
struct NearbyTile: View {
    let business: BusinessSummary
    var friends: [Friend] = []

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear
                .aspectRatio(1, contentMode: .fit)
                .overlay {
                    PlacePhoto(business: business)
                }
                .clipShape(.rect(cornerRadius: 22, style: .continuous))
                .overlay(alignment: .topLeading) {
                    if let offer = business.activeOffer {
                        Text(offer.title)
                            .font(.caption2.weight(.semibold))
                            .lineLimit(1)
                            .foregroundStyle(.white)
                            .padding(.horizontal, 8)
                            .frame(height: 22)
                            .glassSurface()
                            .environment(\.colorScheme, .dark)
                            .padding(8)
                    }
                }
                .overlay(alignment: .bottomLeading) {
                    if !friends.isEmpty {
                        FriendStack(friends: friends, size: 26)
                            .padding(8)
                    }
                }
                .shadow(color: .black.opacity(0.12), radius: 10, y: 6)

            Text(business.name)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .padding(.top, 8)
            StampGoal(business: business, slotSize: 22)
                .padding(.top, 4)
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
        .accessibilityValue(FriendsSummary.text(for: friends) ?? "")
    }
}

/// The reward that's ready to use, in the business's own colours so it can't be missed.
struct ReadyRewardCard: View {
    let card: LoyaltyCard

    var body: some View {
        let brand = card.business.brand
        let reward = card.rewards.first?.title ?? card.business.program.rewardTitle

        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text("Ready to use")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(brand.accent)
                Text(reward)
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(brand.foreground)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.top, 2)
                Text("at \(card.business.name)")
                    .font(.footnote)
                    .foregroundStyle(brand.label)
                    .lineLimit(1)
                Spacer(minLength: 12)
                HStack(spacing: 8) {
                    NavigationLink(value: Route.card(id: card.id)) {
                        Text("Show code")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(brand.background)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 36)
                            .background(brand.foreground, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    ShareLink(
                        item:
                            "I've got a \(reward.lowercased()) waiting at \(card.business.name). It's yours if you want it.",
                        subject: Text(reward)
                    ) {
                        Text("Gift to a friend")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(brand.foreground)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 36)
                            .background(brand.foreground.opacity(0.16), in: Capsule())
                            .overlay(Capsule().strokeBorder(brand.foreground.opacity(0.25), lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(18)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, minHeight: 150, alignment: .leading)
        .background {
            ZStack(alignment: .trailing) {
                brand.background
                PlacePhoto(business: card.business)
                    .frame(width: 170)
                    .mask {
                        LinearGradient(
                            colors: [.clear, .black.opacity(0.85), .black], startPoint: .leading, endPoint: .trailing)
                    }
                LinearGradient(
                    colors: [brand.background, brand.background.opacity(0)], startPoint: .leading, endPoint: .center)
            }
        }
        .clipShape(.rect(cornerRadius: 26, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .strokeBorder(.white.opacity(0.18), lineWidth: 1)
        }
        .shadow(color: brand.background.opacity(0.45), radius: 18, y: 10)
        .accessibilityElement(children: .contain)
    }
}

/// Invite a friend so you both get a stamp.
struct InviteRow: View {
    var body: some View {
        ShareLink(
            item: "Join me on Loop, the app for free stuff at local spots. We both get a free stamp.",
            subject: Text("Join me on Loop")
        ) {
            HStack(spacing: 12) {
                FriendStack(friends: Array(SampleSocial.friends.suffix(3)), size: 30)
                Text("Invite a friend and you both get a free stamp")
                    .font(.subheadline)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(.primary)
                Spacer(minLength: 4)
                Text("Invite")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color(.systemBackground))
                    .padding(.horizontal, 13)
                    .frame(height: 32)
                    .background(Color(.label), in: Capsule())
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .glassSurface(in: .rect(cornerRadius: 22, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

#Preview("Nearby") {
    NavigationStack {
        ScrollView {
            VStack(spacing: 20) {
                if let card = SampleData.cards.first(where: \.hasRewardReady) {
                    ReadyRewardCard(card: card)
                }
                NearbySection(businesses: SampleData.businesses)
            }
            .padding()
        }
        .background(.orange.opacity(0.15))
    }
    .environment(AppModel.preview(source: .sample))
}
