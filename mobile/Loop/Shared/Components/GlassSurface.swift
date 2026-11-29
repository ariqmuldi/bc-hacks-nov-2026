import SwiftUI

extension View {
    /// Liquid Glass on iOS 26 and later, and a frosted material on earlier versions.
    @ViewBuilder
    func glassSurface(in shape: some Shape = Capsule(), interactive: Bool = false) -> some View {
        if #available(iOS 26.0, *) {
            glassEffect(interactive ? .regular.interactive() : .regular, in: shape)
        } else {
            background(.ultraThinMaterial, in: shape)
        }
    }
}

/// A capsule button: solid for the main action, glass for the secondary one.
struct PillButtonStyle: ButtonStyle {
    var isProminent = false
    var height: CGFloat = 34

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.footnote.weight(.medium))
            .lineLimit(1)
            .padding(.horizontal, 13)
            .frame(minHeight: height)
            .foregroundStyle(isProminent ? Color(.systemBackground) : Color(.label))
            .background {
                if isProminent {
                    Capsule().fill(Color(.label))
                } else {
                    Capsule().fill(Color(.systemBackground).opacity(0.8))
                        .overlay(Capsule().strokeBorder(.primary.opacity(0.06), lineWidth: 1))
                }
            }
            .opacity(configuration.isPressed ? 0.7 : 1)
            .contentShape(Capsule())
    }
}

#Preview("Glass and pills") {
    ZStack {
        LinearGradient(colors: [.orange, .pink], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
        VStack(spacing: 16) {
            Text("$32.50 saved")
                .padding(.horizontal, 14)
                .frame(height: 38)
                .glassSurface()
            HStack {
                Button("Gift") {}.buttonStyle(PillButtonStyle())
                Button("Show code") {}.buttonStyle(PillButtonStyle(isProminent: true))
            }
        }
    }
}
