import SwiftUI

/// Scans the QR code on the counter from inside the app, so the stamp goes to this app's card.
/// Where there's no camera, or it's off, a tap link can be pasted instead.
struct TapScannerSheet: View {
    /// Called with the tap link once a Loop code has been scanned or entered.
    let onTapLink: (URL) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var access: CameraAccess?
    @State private var rejectionMessage: String?
    @State private var manualLink = ""

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 20) {
                    cameraArea
                    if let rejectionMessage {
                        Label(rejectionMessage, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline)
                            .foregroundStyle(.orange)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    manualEntry
                }
                .padding(20)
            }
            .navigationTitle("Scan to collect")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                }
            }
            .task {
                access = CameraAccess.current
            }
            .sensoryFeedback(.warning, trigger: rejectionMessage) { _, message in
                message != nil
            }
        }
    }

    // MARK: - Camera

    @ViewBuilder private var cameraArea: some View {
        switch access {
        case .authorized:
            VStack(spacing: 10) {
                QRScannerView { text in
                    submit(text)
                } onFailure: { message in
                    rejectionMessage = "The camera couldn't start. \(message)"
                }
                .frame(height: 340)
                .clipShape(.rect(cornerRadius: 22, style: .continuous))
                Text("Point the camera at the code on the counter.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        case .notDetermined:
            ScannerNotice(
                symbolName: "camera.viewfinder",
                title: "Scan the counter code",
                message: "Loop uses the camera only while this screen is open, to read the code at the counter.",
                actionTitle: "Allow camera"
            ) {
                Task {
                    access = await CameraAccess.request()
                }
            }
        case .denied:
            ScannerNotice(
                symbolName: "camera.fill",
                title: "The camera is off for Loop",
                message: "Turn it on in Settings to scan counter codes, or paste a link below.",
                actionTitle: "Open Settings"
            ) {
                if let url = URL(string: UIApplication.openSettingsURLString) {
                    openURL(url)
                }
            }
        case .unsupported:
            ScannerNotice(
                symbolName: "qrcode.viewfinder",
                title: "This device can't scan codes",
                message: "There's no camera the scanner can use here. Paste a tap link below instead.",
                actionTitle: nil,
                action: {})
        case nil:
            ProgressView()
                .frame(height: 200)
        }
    }

    // MARK: - Manual entry

    private var manualEntry: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Have a link instead?")
                .font(.headline)
            TextField("Tap link", text: $manualLink, prompt: Text("https://…/t/…"))
                .keyboardType(.URL)
                .textContentType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.go)
                .onSubmit {
                    submit(manualLink)
                }
                .padding(12)
                .background(Color(.secondarySystemBackground), in: .rect(cornerRadius: 12, style: .continuous))
            Button("Collect with this link") {
                submit(manualLink)
            }
            .buttonStyle(.bordered)
            .disabled(manualLink.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func submit(_ text: String) {
        if let url = DeepLink.tapURL(fromScannedText: text) {
            rejectionMessage = nil
            onTapLink(url)
        } else {
            rejectionMessage = "That isn't a Loop counter code."
        }
    }
}

/// The placeholder shown where the camera would be, with an optional button.
private struct ScannerNotice: View {
    let symbolName: String
    let title: String
    let message: String
    let actionTitle: String?
    let action: () -> Void

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: symbolName)
                .font(.system(size: 44))
                .foregroundStyle(.tint)
                .accessibilityHidden(true)
            Text(title)
                .font(.title3.weight(.semibold))
                .multilineTextAlignment(.center)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            if let actionTitle {
                Button(actionTitle, action: action)
                    .buttonStyle(.borderedProminent)
                    .padding(.top, 4)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, minHeight: 240)
        .background(Color(.secondarySystemBackground), in: .rect(cornerRadius: 22, style: .continuous))
    }
}

#Preview("Scanner") {
    Color.clear
        .sheet(isPresented: .constant(true)) {
            TapScannerSheet { _ in }
        }
}
