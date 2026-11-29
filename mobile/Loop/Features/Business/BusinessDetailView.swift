import SwiftUI

/// A business's page: its photo fading into its own colours, then glass cards for the program,
/// offers, friends who've been, and the practical details.
struct BusinessDetailView: View {
    @Environment(AppModel.self) private var app
    @State private var model: BusinessDetailViewModel

    init(businessID: String, store: LoopStore) {
        _model = State(initialValue: BusinessDetailViewModel(businessID: businessID, store: store))
    }

    var body: some View {
        @Bindable var model = model
        // The list already has the essentials, so the page appears at once while details load.
        let business = app.business(id: model.businessID) ?? model.detail?.summary

        Group {
            if let business {
                BusinessDetailContent(business: business, model: model)
            } else if case .failed(let message) = model.phase {
                ContentUnavailableView {
                    Label("Couldn't load this place", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(message)
                } actions: {
                    Button("Try again") {
                        Task {
                            await model.load()
                        }
                    }
                }
            } else {
                ProgressView()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await model.load()
        }
        .sheet(item: $model.joinedCard) { card in
            JoinSuccessSheet(card: card, store: app.store)
        }
        .alert(
            "Couldn't join",
            isPresented: Binding(
                get: { model.joinErrorMessage != nil },
                set: { isPresented in
                    if !isPresented {
                        model.joinErrorMessage = nil
                    }
                })
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.joinErrorMessage ?? "")
        }
    }
}

/// The scrolling body of the page.
private struct BusinessDetailContent: View {
    @Environment(AppModel.self) private var app
    let business: BusinessSummary
    let model: BusinessDetailViewModel

    var body: some View {
        let friends = app.friends(visiting: business)

        ScrollView {
            VStack(spacing: 0) {
                BusinessHero(business: business, friends: friends)

                VStack(spacing: 12) {
                    // Inline rather than pinned, so it doesn't cut across the photo.
                    DataSourceBanner(isInline: true)
                    BusinessActions(business: business)
                    BusinessProgramCard(
                        business: business, card: app.store.card(forBusinessID: business.id), model: model)

                    if let detail = model.detail {
                        ForEach(detail.offers) { offer in
                            OfferCard(offer: offer)
                        }
                    } else if let offer = business.activeOffer {
                        OfferCard(offer: offer)
                    }

                    if !friends.isEmpty {
                        FriendsCard(friends: friends)
                    }

                    if let detail = model.detail {
                        GlassCard(title: "About") {
                            Text(detail.description)
                                .font(.subheadline)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        if detail.hours.contains(where: { $0.opens != nil }) {
                            BusinessHoursSection(hours: detail.hours)
                        }
                    }

                    switch model.phase {
                    case .loading where model.detail == nil:
                        ProgressView("Loading details")
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                    case .failed(let message):
                        Label(message, systemImage: "exclamationmark.triangle")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    default:
                        EmptyView()
                    }

                    BusinessLocationSection(business: business)

                    if let detail = model.detail {
                        BusinessContactCard(detail: detail)
                        Text(detail.terms)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 6)
                            .padding(.top, 4)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 28)
            }
        }
        .scrollIndicators(.hidden)
        .ignoresSafeArea(edges: .top)
        .tabBarClearance()
        .background {
            AmbientBackground(business: business)
        }
    }
}

/// The photo across the top, fading into the page, with the name and essentials centred under it.
private struct BusinessHero: View {
    let business: BusinessSummary
    let friends: [Friend]

    var body: some View {
        VStack(spacing: 0) {
            PlacePhoto(business: business)
                .frame(height: 360)
                .mask {
                    LinearGradient(
                        stops: [
                            .init(color: .black, location: 0),
                            .init(color: .black, location: 0.6),
                            .init(color: .clear, location: 1),
                        ],
                        startPoint: .top, endPoint: .bottom)
                }

            VStack(spacing: 6) {
                if !friends.isEmpty {
                    FriendCluster(friends: friends)
                        .padding(.bottom, 2)
                }
                Text(business.name)
                    .font(.largeTitle.weight(.medium))
                    .multilineTextAlignment(.center)
                    .accessibilityAddTraits(.isHeader)
                Text(business.tagline)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                HStack(spacing: 6) {
                    Text(business.category.displayName)
                    if let distance = business.distanceMeters {
                        Text("·").accessibilityHidden(true)
                        Text(DistanceFormatting.walkingText(forMeters: distance))
                    }
                    if business.isOpenNow != nil {
                        Text("·").accessibilityHidden(true)
                        OpenStatusLabel(
                            isOpenNow: business.isOpenNow, todayHours: business.todayHours, showsHours: false)
                    }
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
                .accessibilityElement(children: .combine)
            }
            .padding(.horizontal, 24)
            .padding(.top, -44)
            .padding(.bottom, 20)
        }
    }
}

/// Directions, Share and Save, side by side on one piece of glass.
private struct BusinessActions: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let business: BusinessSummary

    var body: some View {
        let isFavorite = app.isFavorite(business.id)
        HStack(spacing: 0) {
            actionButton("Directions", systemImage: "arrow.triangle.turn.up.right.diamond.fill") {
                if let url = BusinessLocationSection.directionsURL(for: business) {
                    openURL(url)
                }
            }
            Divider().frame(height: 30)
            ShareLink(
                item: "\(business.name) on Loop: \(business.program.summary).",
                subject: Text(business.name)
            ) {
                actionLabel("Share", systemImage: "square.and.arrow.up")
            }
            .buttonStyle(.plain)
            Divider().frame(height: 30)
            actionButton(isFavorite ? "Saved" : "Save", systemImage: isFavorite ? "heart.fill" : "heart") {
                app.toggleFavorite(business.id)
            }
            .sensoryFeedback(.selection, trigger: isFavorite)
        }
        .padding(.vertical, 4)
        .glassSurface(in: .rect(cornerRadius: 26, style: .continuous))
    }

    private func actionButton(_ title: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            actionLabel(title, systemImage: systemImage)
        }
        .buttonStyle(.plain)
    }

    private func actionLabel(_ title: String, systemImage: String) -> some View {
        VStack(spacing: 4) {
            Image(systemName: systemImage)
                .font(.body.weight(.medium))
            Text(title)
                .font(.caption.weight(.medium))
        }
        .frame(maxWidth: .infinity, minHeight: 54)
        .contentShape(.rect)
    }
}

/// An offer the business is running.
private struct OfferCard: View {
    let offer: Offer

    var body: some View {
        GlassCard {
            VStack(alignment: .leading, spacing: 4) {
                Text("Offer")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.orange)
                Text(offer.title)
                    .font(.title3.weight(.semibold))
                Text(offer.description)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                OfferEndText(endsAt: offer.endsAt)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(.top, 2)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

/// Which friends have been, like a guest list.
private struct FriendsCard: View {
    let friends: [Friend]

    var body: some View {
        GlassCard {
            VStack(spacing: 8) {
                FriendCluster(friends: friends)
                if let summary = FriendsSummary.text(for: friends) {
                    Text(summary)
                        .font(.subheadline.weight(.medium))
                }
            }
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .combine)
        }
    }
}

/// Phone and website, when the business has shared them.
private struct BusinessContactCard: View {
    let detail: BusinessDetail

    var body: some View {
        if detail.phone != nil || detail.website != nil {
            GlassCard(title: "Contact") {
                if let phone = detail.phone, let url = phoneURL(for: phone) {
                    Link(destination: url) {
                        Label(phone, systemImage: "phone.fill")
                    }
                }
                if let website = detail.website, let url = URL(string: website) {
                    Link(destination: url) {
                        Label(url.host() ?? website, systemImage: "globe")
                    }
                }
            }
            .font(.subheadline)
        }
    }

    private func phoneURL(for phone: String) -> URL? {
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        return digits.isEmpty ? nil : URL(string: "tel:\(digits)")
    }
}

#Preview("Business page") {
    let app = AppModel.preview(source: .sample)
    return NavigationStack {
        BusinessDetailView(businessID: "biz_tidewater_tea", store: app.store)
            .loopRouteDestinations()
    }
    .environment(app)
}

#Preview("Business page, not joined") {
    let app = AppModel.preview(source: .sample)
    return NavigationStack {
        BusinessDetailView(businessID: "biz_rise_crumb", store: app.store)
            .loopRouteDestinations()
    }
    .environment(app)
}
