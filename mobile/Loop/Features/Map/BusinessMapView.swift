import MapKit
import SwiftUI

/// The Map tab: every business as a branded pin, with a preview card for the selected one.
struct BusinessMapView: View {
    @Environment(AppModel.self) private var app
    @State private var position: MapCameraPosition = .automatic
    @State private var selectedID: String?
    @State private var category: BusinessCategory?
    @State private var hasFramedMap = false

    var body: some View {
        @Bindable var router = app.router
        let businesses = app.businesses
        let visible = businesses.filter { category == nil || $0.category == category }
        let selected = visible.first { $0.id == selectedID }

        NavigationStack(path: $router.mapPath) {
            Map(position: $position, selection: $selectedID) {
                UserAnnotation()
                ForEach(visible) { business in
                    Annotation(business.name, coordinate: business.coordinate.clLocationCoordinate, anchor: .bottom) {
                        BusinessPin(business: business, isSelected: business.id == selectedID)
                    }
                    .tag(business.id)
                }
            }
            .mapStyle(.standard(pointsOfInterest: .excludingAll))
            .mapControls {
                MapUserLocationButton()
                MapCompass()
                MapScaleView()
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    DataSourceBanner()
                    CategoryChipBar(selection: $category, categories: categories(in: businesses))
                        .padding(.vertical, 8)
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if let selected {
                    MapPreviewCard(business: selected)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .animation(.snappy, value: selectedID)
            .navigationTitle("Map")
            .navigationBarTitleDisplayMode(.inline)
            .loopRouteDestinations()
            .onChange(of: category) {
                selectedID = nil
            }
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

    private func categories(in businesses: [BusinessSummary]) -> [BusinessCategory] {
        let present = Set(businesses.map(\.category))
        return BusinessCategory.allCases.filter(present.contains)
    }
}

#Preview("Map") {
    BusinessMapView()
        .environment(AppModel.preview())
}
