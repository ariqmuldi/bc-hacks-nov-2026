import SwiftUI

/// Today's deals as big photo cards, one centred with its neighbours peeking in at the edges.
struct DealCarousel: View {
    let picks: [DealPick]
    @Binding var focusedID: String?

    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 12) {
                ForEach(picks) { pick in
                    NavigationLink(value: Route.business(id: pick.business.id)) {
                        DealCard(pick: pick)
                    }
                    .buttonStyle(.plain)
                    .containerRelativeFrame(.horizontal) { width, _ in max(width - 120, 220) }
                    .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                        content
                            .scaleEffect(phase.isIdentity ? 1 : 0.86)
                            .opacity(phase.isIdentity ? 1 : 0.8)
                    }
                }
            }
            .scrollTargetLayout()
        }
        .contentMargins(.horizontal, 60, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned)
        .scrollPosition(id: $focusedID)
        .scrollIndicators(.hidden)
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

/// The current deal's photo, blurred into a soft wash of its colours behind the whole screen.
struct AmbientBackground: View {
    let business: BusinessSummary?

    var body: some View {
        ZStack {
            Color(.systemBackground)
            if let business {
                PlacePhoto(business: business)
                    .scaleEffect(1.5)
                    .blur(radius: 70)
                    .saturation(1.7)
                    .id(business.id)
                    .transition(.opacity)
            }
            LinearGradient(
                colors: [
                    Color(.systemBackground).opacity(0.45),
                    Color(.systemBackground).opacity(0.28),
                    Color(.systemBackground).opacity(0.55),
                    Color(.systemBackground).opacity(0.72),
                ],
                startPoint: .top, endPoint: .bottom)
        }
        .animation(.easeInOut(duration: 0.45), value: business?.id)
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }
}

#Preview("Deal carousel") {
    @Previewable @State var focused: String?
    let app = AppModel.preview(source: .sample)
    NavigationStack {
        DealCarousel(
            picks: DealPicker.picks(businesses: SampleData.businesses, cards: SampleData.cards, now: .now),
            focusedID: $focused)
    }
    .environment(app)
}
