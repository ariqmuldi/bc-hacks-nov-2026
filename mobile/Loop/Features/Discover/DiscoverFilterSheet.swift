import SwiftUI

/// The filter options behind the Discover toolbar button.
struct DiscoverFilterSheet: View {
    @Binding var filter: DiscoverFilter
    /// Distance filters need the user's location.
    let hasLocation: Bool

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("Open now", systemImage: "clock.fill", isOn: $filter.isOpenNowOnly)
                    Toggle("Has an offer", systemImage: "tag.fill", isOn: $filter.hasOfferOnly)
                    Toggle("Favorites only", systemImage: "heart.fill", isOn: $filter.isFavoritesOnly)
                }
                Section {
                    Picker("Distance", systemImage: "figure.walk", selection: $filter.distanceLimit) {
                        Text("Any distance").tag(DiscoverFilter.DistanceLimit?.none)
                        ForEach(DiscoverFilter.DistanceLimit.allCases) { limit in
                            Text(limit.title).tag(DiscoverFilter.DistanceLimit?.some(limit))
                        }
                    }
                    .disabled(!hasLocation)
                } footer: {
                    if !hasLocation {
                        Text("Turn on location to filter by distance.")
                    }
                }
                Section {
                    Button("Clear filters", role: .destructive) {
                        filter.clearOptions()
                    }
                    .disabled(filter.activeOptionCount == 0)
                }
            }
            .navigationTitle("Filters")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

#Preview("Filters") {
    @Previewable @State var filter = DiscoverFilter(hasOfferOnly: true)
    DiscoverFilterSheet(filter: $filter, hasLocation: true)
}
