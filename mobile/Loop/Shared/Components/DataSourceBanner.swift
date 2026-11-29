import SwiftUI

/// Says so, plainly, whenever the data on screen isn't live from the server.
struct DataSourceBanner: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        switch app.store.source {
        case .sample:
            BannerRow(symbolName: "exclamationmark.triangle.fill", tint: .orange) {
                Text("Sample data").fontWeight(.semibold)
                Text("Can't reach \(serverName). These places and cards are examples.")
            } action: {
                Button("Server") {
                    app.router.isShowingSettings = true
                }
            }
        case .offline(let lastUpdated):
            BannerRow(symbolName: "wifi.slash", tint: .secondary) {
                Text("Offline").fontWeight(.semibold)
                Text("Showing what was saved \(lastUpdated, format: .relative(presentation: .named)).")
            } action: {
                EmptyView()
            }
        case .connecting, .live:
            EmptyView()
        }
    }

    private var serverName: String {
        let url = app.server.baseURL
        guard let host = url.host() else { return url.absoluteString }
        return url.port.map { "\(host):\($0)" } ?? host
    }
}

/// The shared layout for a banner: icon, two lines of text, optional button.
private struct BannerRow<Message: View, Action: View>: View {
    let symbolName: String
    let tint: Color
    @ViewBuilder let message: Message
    @ViewBuilder let action: Action

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: symbolName)
                .foregroundStyle(tint)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                message
            }
            .font(.footnote)
            Spacer(minLength: 8)
            action
                .font(.footnote.weight(.semibold))
                .buttonStyle(.bordered)
                .controlSize(.small)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 9)
        .frame(maxWidth: .infinity, alignment: .leading)
        // Backgrounds extend into the safe area by default, which would cover the navigation bar.
        .background(tint.opacity(0.14), ignoresSafeAreaEdges: [])
        .background(.bar, ignoresSafeAreaEdges: [])
        .overlay(alignment: .bottom) {
            Divider()
        }
        .accessibilityElement(children: .combine)
    }
}

extension View {
    /// Pins the data-source banner under the navigation bar.
    func dataSourceBanner() -> some View {
        safeAreaInset(edge: .top, spacing: 0) {
            DataSourceBanner()
        }
    }
}

#Preview("Sample data") {
    NavigationStack {
        List(SampleData.businesses) { business in
            Text(business.name)
        }
        .navigationTitle("Discover")
        .dataSourceBanner()
    }
    .environment(AppModel.preview(source: .sample))
}

#Preview("Offline") {
    NavigationStack {
        List(SampleData.businesses) { business in
            Text(business.name)
        }
        .navigationTitle("Discover")
        .dataSourceBanner()
    }
    .environment(AppModel.preview(source: .offline(lastUpdated: .now.addingTimeInterval(-5400))))
}
