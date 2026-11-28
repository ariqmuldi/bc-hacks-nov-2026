import SwiftUI

/// Turns the screen all the way up while a view is showing, so a scanner can read a code on it.
private struct ScreenBrightnessBoost: ViewModifier {
    @Environment(\.scenePhase) private var scenePhase
    @State private var originalBrightness: CGFloat?

    func body(content: Content) -> some View {
        content
            .onAppear(perform: boost)
            .onDisappear(perform: restore)
            .onChange(of: scenePhase) { _, phase in
                if phase == .active {
                    boost()
                } else {
                    restore()
                }
            }
    }

    private var screen: UIScreen? {
        UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.screen }
            .first
    }

    private func boost() {
        guard originalBrightness == nil, let screen else { return }
        originalBrightness = screen.brightness
        screen.brightness = 1
    }

    private func restore() {
        guard let originalBrightness, let screen else { return }
        screen.brightness = originalBrightness
        self.originalBrightness = nil
    }
}

extension View {
    /// Raises the screen brightness while this view is visible, and puts it back afterwards.
    func boostsScreenBrightness() -> some View {
        modifier(ScreenBrightnessBoost())
    }
}
