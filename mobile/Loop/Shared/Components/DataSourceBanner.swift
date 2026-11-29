import SwiftUI

/// Says so when the data on screen is saved rather than live.
///
/// Sample data shows no banner: the app falls back to it when the server can't be reached, which is
/// how it runs in demos, and a "can't reach localhost" warning there is noise. Settings still shows
/// which server the app is using.
struct DataSourceBanner: View {
    @Environment(AppModel.self) private var app
    /// A rounded card inside the page's content, for pages whose photo runs under the navigation bar.
    var isInline = false

    var body: some View {
        switch app.store.source {
        case .offline(let lastUpdated):
            BannerRow(symbolName: "wifi.slash", tint: .secondary, isInline: isInline) {
                Text("Offline").fontWeight(.semibold)
                Text("Showing what was saved \(lastUpdated, format: .relative(presentation: .named)).")
            } action: {
                EmptyView()
            }
        case .sample, .connecting, .live:
            EmptyView()
        }
    }
}

/// The shared layout for a banner: icon, two lines of text, optional button.
private struct BannerRow<Message: View, Action: View>: View {
    let symbolName: String
    let tint: Color
    let isInline: Bool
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
        .padding(.horizontal, isInline ? 14 : 16)
        .padding(.vertical, isInline ? 11 : 9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            if isInline {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(tint.opacity(0.14))
                    .background(.bar, in: .rect(cornerRadius: 18, style: .continuous))
            }
        }
        // Backgrounds extend into the safe area by default, which would cover the navigation bar.
        .background(isInline ? .clear : tint.opacity(0.14), ignoresSafeAreaEdges: [])
        .background(isInline ? AnyShapeStyle(.clear) : AnyShapeStyle(.bar), ignoresSafeAreaEdges: [])
        .overlay(alignment: .bottom) {
            if !isInline {
                Divider()
            }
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
