import SwiftUI

/// Explains nearby alerts before the system asks for location and notification permission.
struct NearbyAlertsExplainer: View {
    /// Called when the user chooses to turn the feature on.
    let onEnable: () -> Void

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(spacing: 22) {
            Image(systemName: "mappin.and.ellipse")
                .font(.system(size: 52))
                .foregroundStyle(.tint)
                .frame(width: 120, height: 120)
                .background(.tint.opacity(0.13), in: .circle)
                .padding(.top, 28)
                .accessibilityHidden(true)

            VStack(spacing: 8) {
                Text("Alerts when you're close")
                    .font(.title.weight(.bold))
                    .multilineTextAlignment(.center)
                Text(
                    "Loop can remind you as you walk past a place where something is waiting for you, "
                        + "or into a spot a business picked for a promotion."
                )
                .font(.body)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            }

            VStack(alignment: .leading, spacing: 14) {
                point(
                    symbolName: "gift.fill",
                    text: "Only for places you've joined: a reward is ready, you're 1 or 2 stamps away, "
                        + "or there's an offer.")
                point(
                    symbolName: "mappin.circle.fill",
                    text: "Businesses you've joined can also pick spots for a promotion, like a library or "
                        + "bus stop. Only if you accept their promotions.")
                point(
                    symbolName: "moon.zzz.fill",
                    text: "At most one alert per business per day, and never between 9pm and 9am.")
                point(
                    symbolName: "lock.shield.fill",
                    text: "Your location stays on your phone. When you reach a promotion's spot, Loop tells "
                        + "our server which promotion it was, never where you are.")
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Spacer(minLength: 0)

            VStack(spacing: 10) {
                Button {
                    onEnable()
                    dismiss()
                } label: {
                    Text("Turn on nearby alerts")
                        .font(.headline)
                        .frame(maxWidth: .infinity, minHeight: 30)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                Button("Not now") {
                    dismiss()
                }
                .font(.subheadline.weight(.medium))
                Text("iOS will ask for location and notification access next.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 16)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private func point(symbolName: String, text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: symbolName)
                .foregroundStyle(.tint)
                .frame(width: 28)
                .accessibilityHidden(true)
            Text(text)
                .font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

#Preview("Nearby alerts explainer") {
    Color.clear
        .sheet(isPresented: .constant(true)) {
            NearbyAlertsExplainer {}
        }
}
