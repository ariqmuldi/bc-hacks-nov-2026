import SwiftUI

/// A business's page: who they are, their loyalty program, offers, hours and how to get there.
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
        .toolbar {
            if let business {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    BusinessToolbarActions(business: business)
                }
            }
        }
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

/// Favorite and share buttons for the navigation bar.
private struct BusinessToolbarActions: View {
    @Environment(AppModel.self) private var app
    let business: BusinessSummary

    var body: some View {
        let isFavorite = app.isFavorite(business.id)

        Button(
            isFavorite ? "Remove from favorites" : "Add to favorites",
            systemImage: isFavorite ? "heart.fill" : "heart"
        ) {
            app.toggleFavorite(business.id)
        }
        .sensoryFeedback(.selection, trigger: isFavorite)

        // A link only helps other people when it points at a server they can reach.
        if app.store.source == .live, let url = joinURL {
            ShareLink(
                item: url,
                subject: Text(business.name),
                message: Text("Collect stamps at \(business.name) with Loop.")
            ) {
                Label("Share", systemImage: "square.and.arrow.up")
            }
        }
    }

    /// The web page where anyone can join this business's program.
    private var joinURL: URL? {
        app.server.baseURL.appending(path: "j").appending(path: business.slug)
    }
}

/// The scrolling body of the page.
private struct BusinessDetailContent: View {
    @Environment(AppModel.self) private var app
    let business: BusinessSummary
    let model: BusinessDetailViewModel

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                BusinessHeader(business: business)
                BusinessStatusRow(business: business)
                BusinessProgramSection(
                    business: business, card: app.store.card(forBusinessID: business.id), model: model)

                if let detail = model.detail {
                    BusinessDetailSections(business: business, detail: detail)
                } else if let offer = business.activeOffer {
                    SectionCard(title: "Offer") {
                        OfferRow(offer: offer)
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
            }
            .padding(16)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(business.name)
        .dataSourceBanner()
    }
}

/// The parts of the page that need the full detail response.
private struct BusinessDetailSections: View {
    let business: BusinessSummary
    let detail: BusinessDetail

    var body: some View {
        if !detail.offers.isEmpty {
            SectionCard(title: detail.offers.count == 1 ? "Offer" : "Offers") {
                ForEach(detail.offers) { offer in
                    OfferRow(offer: offer)
                }
            }
        }

        SectionCard(title: "About") {
            Text(detail.description)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }

        if detail.hours.contains(where: { $0.opens != nil }) {
            BusinessHoursSection(hours: detail.hours)
        }

        if detail.phone != nil || detail.website != nil {
            SectionCard(title: "Contact") {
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

        SectionCard(title: "Program terms") {
            Text(detail.terms)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func phoneURL(for phone: String) -> URL? {
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        return digits.isEmpty ? nil : URL(string: "tel:\(digits)")
    }
}

#Preview("Business page") {
    let app = AppModel.preview()
    return NavigationStack {
        BusinessDetailView(businessID: "biz_rise_crumb", store: app.store)
            .loopRouteDestinations()
    }
    .environment(app)
}

#Preview("Business page, member") {
    let app = AppModel.preview()
    return NavigationStack {
        BusinessDetailView(businessID: "biz_library_cafe", store: app.store)
            .loopRouteDestinations()
    }
    .environment(app)
}
