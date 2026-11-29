import MapKit
import SwiftUI

/// The Map tab, laid out like Apple Maps: the map fills the screen, the system controls float on glass,
/// and a glass panel at the bottom holds search and a row of places that follows the selected pin.
struct BusinessMapView: View {
    @Environment(AppModel.self) private var app
    @State private var position: MapCameraPosition = .automatic
    @State private var selectedID: String?
    @State private var query = ""
    @State private var hasFramedMap = false

    var body: some View {
        @Bindable var router = app.router
        let businesses = app.businesses
        let visible =
            query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            ? FeedComposer.sortedByDistance(businesses)
            : FeedComposer.results(businesses: businesses, filter: DiscoverFilter(query: query), favoriteIDs: [])

        NavigationStack(path: $router.mapPath) {
            Map(position: $position, selection: $selectedID) {
                UserAnnotation()
                ForEach(visible) { business in
                    Annotation(business.name, coordinate: business.coordinate.clLocationCoordinate, anchor: .bottom) {
                        PlacePin(business: business, isSelected: business.id == selectedID)
                    }
                    .annotationTitles(.hidden)
                    .tag(business.id)
                }
            }
            .mapStyle(.standard(elevation: .realistic, pointsOfInterest: .excludingAll))
            .mapControls {
                MapUserLocationButton()
                MapCompass()
                MapPitchToggle()
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                DataSourceBanner()
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                MapPanel(places: visible, query: $query, selectedID: $selectedID)
                    .padding(.horizontal, 12)
                    .padding(.bottom, 8)
            }
            .animation(.snappy, value: selectedID)
            .onChange(of: selectedID) { _, id in
                guard let id, let business = visible.first(where: { $0.id == id }) else { return }
                withAnimation(.easeInOut(duration: 0.6)) {
                    position = .camera(
                        MapCamera(centerCoordinate: business.coordinate.clLocationCoordinate, distance: 1_400))
                }
            }
            .toolbarVisibility(.hidden, for: .navigationBar)
            .loopRouteDestinations()
            .task(id: app.store.hasLoaded) {
                frameMapIfNeeded(businesses: businesses)
            }
        }
    }

    /// Opens the map on the user or the campus once, as soon as there is something to show.
    private func frameMapIfNeeded(businesses: [BusinessSummary]) {
        guard !hasFramedMap, app.store.hasLoaded else { return }
        hasFramedMap = true
        let center = MapFraming.center(user: app.location.coordinate, businesses: businesses)
        position = .region(
            MKCoordinateRegion(
                center: center.clLocationCoordinate,
                latitudinalMeters: MapFraming.spanMeters,
                longitudinalMeters: MapFraming.spanMeters))
    }
}

/// The glass panel at the bottom of the map: search, and the places in view.
private struct MapPanel: View {
    @Environment(AppModel.self) private var app
    let places: [BusinessSummary]
    @Binding var query: String
    @Binding var selectedID: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(.secondary)
                    .accessibilityHidden(true)
                TextField("Search places and deals", text: $query)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button("Clear search", systemImage: "xmark.circle.fill") {
                        query = ""
                    }
                    .labelStyle(.iconOnly)
                    .foregroundStyle(.secondary)
                }
            }
            .font(.body)
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(Color(.systemBackground).opacity(0.6), in: Capsule())

            if places.isEmpty {
                Text("No places match \u{201C}\(query)\u{201D}")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, minHeight: 84)
            } else {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 10) {
                        ForEach(places) { business in
                            NavigationLink(value: Route.business(id: business.id)) {
                                MapPlaceCard(
                                    business: business, friends: app.friends(visiting: business),
                                    isSelected: business.id == selectedID)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .scrollTargetLayout()
                }
                .scrollTargetBehavior(.viewAligned)
                .scrollPosition(id: $selectedID, anchor: .leading)
                .scrollIndicators(.hidden)
                .frame(height: 84)
            }
        }
        .padding(12)
        .glassSurface(in: .rect(cornerRadius: 28, style: .continuous))
    }
}

/// A place in the map panel's row.
private struct MapPlaceCard: View {
    let business: BusinessSummary
    let friends: [Friend]
    let isSelected: Bool

    var body: some View {
        HStack(spacing: 10) {
            PlacePhoto(business: business)
                .frame(width: 64, height: 64)
                .clipShape(.rect(cornerRadius: 14, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(business.name)
                    .font(.subheadline.weight(.medium))
                    .lineLimit(1)
                if let offer = business.activeOffer {
                    Text(offer.title)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                } else {
                    StampGoal(business: business, slotSize: 20)
                }
                if !friends.isEmpty {
                    FriendStack(friends: friends, size: 18)
                        .padding(.top, 2)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .frame(width: 250, height: 84)
        .background(
            Color(.systemBackground).opacity(isSelected ? 0.9 : 0.5),
            in: .rect(cornerRadius: 20, style: .continuous)
        )
        .overlay {
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(isSelected ? Color.primary.opacity(0.85) : .clear, lineWidth: 1.5)
        }
        .contentShape(.rect(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(isSelected ? [.isSelected] : [])
    }
}

/// A business on the map: its photo in a round pin, with its name underneath once it's selected.
struct PlacePin: View {
    let business: BusinessSummary
    let isSelected: Bool

    var body: some View {
        let size: CGFloat = isSelected ? 56 : 42
        VStack(spacing: 4) {
            PlacePhoto(business: business)
                .frame(width: size, height: size)
                .clipShape(Circle())
                .overlay(Circle().strokeBorder(.white, lineWidth: 3))
                .overlay(alignment: .topTrailing) {
                    if business.activeOffer != nil {
                        Circle()
                            .fill(.orange)
                            .frame(width: 13, height: 13)
                            .overlay(Circle().strokeBorder(.white, lineWidth: 2))
                            .offset(x: 2, y: -2)
                    }
                }
                .shadow(color: .black.opacity(0.3), radius: 5, y: 3)
            if isSelected {
                Text(business.name)
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 9)
                    .padding(.vertical, 4)
                    .glassSurface()
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
            }
        }
        .animation(.spring(duration: 0.3, bounce: 0.3), value: isSelected)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(business.activeOffer.map { "\(business.name), \($0.title)" } ?? business.name)
    }
}

#Preview("Map") {
    BusinessMapView()
        .environment(AppModel.preview(source: .sample))
}
