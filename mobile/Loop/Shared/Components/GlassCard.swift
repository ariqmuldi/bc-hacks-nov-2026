import SwiftUI

/// A rounded glass panel with an optional small title, for pages that sit on a photo's colour wash.
struct GlassCard<Content: View>: View {
    var title: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let title {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .accessibilityAddTraits(.isHeader)
            }
            content
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .glassSurface(in: .rect(cornerRadius: 26, style: .continuous))
    }
}

#Preview("Glass card") {
    ZStack {
        LinearGradient(colors: [.orange.opacity(0.4), .pink.opacity(0.3)], startPoint: .top, endPoint: .bottom)
            .ignoresSafeArea()
        GlassCard(title: "About") {
            Text("A quiet espresso bar a few steps from the main library.")
                .font(.subheadline)
        }
        .padding()
    }
}
