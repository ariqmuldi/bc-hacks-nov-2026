import SwiftUI

struct HomeView: View {
    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                Image(systemName: "sparkles")
                    .font(.system(size: 48))
                    .foregroundStyle(.tint)
                    .accessibilityHidden(true)
                Text("Loop")
                    .font(.largeTitle.bold())
                Text("Edit HomeView.swift to get started.")
                    .foregroundStyle(.secondary)
            }
            .padding()
        }
    }
}

#Preview {
    HomeView()
}
