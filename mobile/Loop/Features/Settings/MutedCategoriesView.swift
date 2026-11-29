import SwiftUI

/// Silences offers and nearby alerts from whole categories of business.
struct MutedCategoriesView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        List {
            Section {
                ForEach(BusinessCategory.allCases) { category in
                    Toggle(
                        isOn: Binding(
                            get: { app.preferences.mutedCategories.contains(category) },
                            set: { isMuted in
                                var muted = app.preferences.mutedCategories
                                if isMuted {
                                    muted.insert(category)
                                } else {
                                    muted.remove(category)
                                }
                                app.preferences.mutedCategories = muted
                            })
                    ) {
                        Label(category.displayName, systemImage: category.symbolName)
                    }
                }
            } footer: {
                Text(
                    "Muted categories don't send offer notifications or nearby alerts. "
                        + "Stamp and reward updates still arrive, and offers still show in your inbox.")
            }
        }
        .navigationTitle("Muted categories")
        .navigationBarTitleDisplayMode(.inline)
        .task(id: app.preferences.mutedCategories) {
            await app.updateNearbyAlertRegions()
        }
    }
}

#Preview("Muted categories") {
    NavigationStack {
        MutedCategoriesView()
    }
    .environment(AppModel.preview())
}
