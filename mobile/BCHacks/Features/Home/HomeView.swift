import SwiftUI

struct HomeView: View {
    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                Image(systemName: "sparkles")
                    .font(.system(size: 48))
                    .foregroundStyle(.tint)
                    .accessibilityHidden(true)
                Text("BC Hacks")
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
