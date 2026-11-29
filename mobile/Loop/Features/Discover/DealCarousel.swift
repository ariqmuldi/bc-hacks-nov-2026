import SwiftUI

/// Today's deals as big photo cards, one centred with its neighbours peeking in at the edges.
struct DealCarousel: View {
    /// The gap between cards, which the scroll progress has to account for.
    private static let spacing: CGFloat = 12
    /// The space either side of the centred card, where its neighbours peek in.
    private static let margin: CGFloat = 72

    let picks: [DealPick]
    @Binding var focusedID: String?
    /// How far through the cards the user has scrolled: 0 on the first, 1.5 halfway from the second to the third.
    @Binding var progress: Double

    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: Self.spacing) {
                ForEach(picks) { pick in
                    NavigationLink(value: Route.business(id: pick.business.id)) {
                        DealCard(pick: pick)
                    }
                    .buttonStyle(.plain)
                    // The container is already the width between the margins, so each card fills it.
                    .containerRelativeFrame(.horizontal)
                    .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                        content
                            .scaleEffect(phase.isIdentity ? 1 : 0.86)
                            .opacity(phase.isIdentity ? 1 : 0.8)
                    }
                }
            }
            .scrollTargetLayout()
        }
        .contentMargins(.horizontal, Self.margin, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned)
        .scrollPosition(id: $focusedID)
        .onScrollGeometryChange(for: Double.self) { geometry in
            // The container is the space between the margins, so it's one card wide.
            let page = geometry.containerSize.width + Self.spacing
            return page > 0 ? (geometry.contentOffset.x + geometry.contentInsets.leading) / page : 0
        } action: { _, value in
            progress = min(max(value, 0), Double(max(picks.count - 1, 0)))
        }
        .scrollIndicators(.hidden)
        // Let the cards' shadows spill past the row instead of ending in a hard line.
        .scrollClipDisabled()
        .frame(height: DealCard.height)
        .sensoryFeedback(.selection, trigger: focusedID)
    }
}

/// One deal: the place's photo, who of your friends has been, and why to go today.
struct DealCard: View {
    static let height: CGFloat = 300

    @Environment(AppModel.self) private var app
    let pick: DealPick

    var body: some View {
        let friends = app.friends(visiting: pick.business)
        PlacePhoto(business: pick.business)
            .frame(height: Self.height)
            .overlay {
                LinearGradient(
                    stops: [
                        .init(color: .black.opacity(0.28), location: 0),
                        .init(color: .clear, location: 0.22),
                        .init(color: .clear, location: 0.36),
                        .init(color: .black.opacity(0.8), location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom)
            }
            .overlay(alignment: .topLeading) {
                Text(pick.tag)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10)
                    .frame(height: 26)
                    .glassSurface()
                    .environment(\.colorScheme, .dark)
                    .padding(12)
            }
            .overlay(alignment: .bottom) {
                VStack(spacing: 0) {
                    if !friends.isEmpty {
                        FriendCluster(friends: friends)
                            .padding(.bottom, 6)
                    }
                    Text(pick.business.name)
                        .font(.title3.weight(.semibold))
                        .lineLimit(1)
                    Text(pick.line)
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.92))
                        .lineLimit(2)
                        .padding(.top, 3)
                    if let summary = FriendsSummary.text(for: friends) {
                        Text(summary)
                            .font(.caption)
                            .foregroundStyle(.white.opacity(0.78))
                            .padding(.top, 4)
                    }
                }
                .multilineTextAlignment(.center)
                .foregroundStyle(.white)
                .padding(.horizontal, 14)
                .padding(.bottom, 14)
            }
            .clipShape(.rect(cornerRadius: 30, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 30, style: .continuous)
                    .strokeBorder(.white.opacity(0.3), lineWidth: 1)
            }
            .shadow(color: .black.opacity(0.22), radius: 18, y: 12)
            .contentShape(.rect(cornerRadius: 30, style: .continuous))
            .accessibilityElement(children: .combine)
    }
}

/// Photos blurred into a soft wash of their colours.
///
/// It follows the scroll position: the next photo fades in over the current one as the user drags, so
/// the colour shifts with their finger instead of jumping when a card lands.
struct PhotoWash: View {
    let businesses: [BusinessSummary]
    var progress: Double = 0
    /// How much the colours are boosted. Business pages use the full amount; Discover keeps it gentler.
    var saturation: Double = 1.7

    var body: some View {
        let clamped = min(max(progress, 0), Double(max(businesses.count - 1, 0)))
        let base = Int(clamped.rounded(.down))
        let blend = clamped - Double(base)

        ZStack {
            ForEach(Array(businesses.enumerated()), id: \.element.id) { index, business in
                let opacity = index == base ? 1 : (index == base + 1 ? blend : 0)
                if opacity > 0.001 {
                    PlacePhoto(business: business)
                        .scaleEffect(1.5)
                        .blur(radius: 70)
                        .saturation(saturation)
                        .opacity(opacity)
                }
            }
        }
        .accessibilityHidden(true)
    }
}

/// The current deal's colours glowing behind the top of Discover, fading out under the cards so the
/// rest of the page sits on a plain background.
struct CarouselGlow: View {
    let businesses: [BusinessSummary]
    let progress: Double

    var body: some View {
        PhotoWash(businesses: businesses, progress: progress, saturation: 1.25)
            .overlay(Color(.systemBackground).opacity(0.6))
            .mask {
                LinearGradient(
                    stops: [
                        .init(color: .black, location: 0),
                        .init(color: .black, location: 0.62),
                        .init(color: .clear, location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom)
            }
            .clipped()
            .allowsHitTesting(false)
    }
}

/// One place's photo as a soft wash of its colours behind the whole screen.
struct AmbientBackground: View {
    let business: BusinessSummary?

    var body: some View {
        ZStack {
            Color(.systemBackground)
            PhotoWash(businesses: business.map { [$0] } ?? [])
            LinearGradient(
                colors: [
                    Color(.systemBackground).opacity(0.45),
                    Color(.systemBackground).opacity(0.28),
                    Color(.systemBackground).opacity(0.55),
                    Color(.systemBackground).opacity(0.72),
                ],
                startPoint: .top, endPoint: .bottom)
        }
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

#Preview("Deal carousel") {
    @Previewable @State var focused: String?
    @Previewable @State var progress = 0.0
    let app = AppModel.preview(source: .sample)
    NavigationStack {
        DealCarousel(
            picks: DealPicker.picks(businesses: SampleData.businesses, cards: SampleData.cards, now: .now),
            focusedID: $focused, progress: $progress)
    }
    .environment(app)
}
