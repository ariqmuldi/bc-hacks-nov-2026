import SwiftUI

/// Invites the user to turn on location, or explains how when they've declined before.
/// Hidden once location is on.
struct LocationPromptCard: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL

    var body: some View {
        switch app.location.authorization {
        case .notDetermined:
            card(
                title: "See what's closest",
                message: "Loop can sort places by distance. Your location stays on your phone.",
                buttonTitle: "Use my location"
            ) {
                app.requestLocationAccess()
            }
        case .denied:
            card(
                title: "Location is off",
                message: "Places are listed by name. Turn on location in Settings to sort by distance.",
                buttonTitle: "Open Settings"
            ) {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    openURL(url)
                }
            }
        case .whenInUse, .always:
            EmptyView()
        }
    }

    private func card(
        title: String, message: String, buttonTitle: String, action: @escaping () -> Void
    ) -> some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: "location.fill")
                .font(.title3)
                .foregroundStyle(.tint)
                .frame(width: 44, height: 44)
                .background(.tint.opacity(0.14), in: .circle)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                Text(message)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Button(buttonTitle, action: action)
                    .font(.footnote.weight(.semibold))
                    .padding(.top, 2)
            }
            Spacer(minLength: 0)
        }
        .padding(14)
        .background(.thickMaterial, in: .rect(cornerRadius: 16, style: .continuous))
        .padding(.horizontal, 20)
    }
}

#Preview("Location prompt") {
    LocationPromptCard()
        .environment(AppModel.preview())
}
