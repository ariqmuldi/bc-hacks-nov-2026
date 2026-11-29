import SwiftUI

/// The code staff scan or type at the counter, as a QR code and as text.
struct ScanCodeSection: View {
    let scanCode: String

    var body: some View {
        SectionCard(title: "Show at the counter") {
            VStack(spacing: 12) {
                QRCodeView(text: scanCode)
                    .frame(maxWidth: 220)
                    .shadow(color: .black.opacity(0.08), radius: 6, y: 2)
                Text(scanCode)
                    .font(.title3.weight(.semibold).monospaced())
                    .textSelection(.enabled)
                    .accessibilityLabel("Card code \(scanCode.map(String.init).joined(separator: " "))")
                Text("Staff scan this code, or type it in, to add your stamp or redeem a reward.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
        }
        .boostsScreenBrightness()
    }
}

#Preview("Scan code") {
    ScanCodeSection(scanCode: "LP-7K2M-9QXD")
        .padding()
        .background(Color(.systemGroupedBackground))
}
