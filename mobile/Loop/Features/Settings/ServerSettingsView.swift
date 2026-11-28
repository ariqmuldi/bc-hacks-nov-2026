import SwiftUI

/// Lets a developer or demo host point the app at a different Loop server.
struct ServerSettingsView: View {
    @Environment(AppModel.self) private var app
    @State private var address = ""
    @State private var isInvalid = false
    @State private var isApplying = false

    var body: some View {
        Form {
            Section {
                TextField("Server address", text: $address, prompt: Text("http://192.168.1.20:3000"))
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.done)
                    .onSubmit(apply)
                Button("Use this server", action: apply)
                    .disabled(address.trimmingCharacters(in: .whitespaces).isEmpty || isApplying)
            } header: {
                Text("Loop server")
            } footer: {
                if isInvalid {
                    Text("That doesn't look like a server address. Try something like http://192.168.1.20:3000.")
                        .foregroundStyle(.red)
                } else {
                    Text(
                        "The simulator reaches a server running on your Mac at http://localhost:3000. "
                            + "On an iPhone, use your Mac's address on the same Wi-Fi, or a public https address.")
                }
            }

            Section {
                LabeledContent("In use", value: app.server.baseURL.absoluteString)
                LabeledContent("Built-in default", value: ServerConfiguration.defaultBaseURL().absoluteString)
                if app.server.isOverride {
                    Button("Go back to the default") {
                        Task {
                            isApplying = true
                            await app.resetServerAddress()
                            address = app.server.baseURL.absoluteString
                            isApplying = false
                        }
                    }
                    .disabled(isApplying)
                }
            } footer: {
                Text("Cards belong to the server that issued them, so each server shows its own cards.")
            }
        }
        .navigationTitle("Server")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            address = app.server.baseURL.absoluteString
        }
    }

    private func apply() {
        Task {
            isApplying = true
            isInvalid = !(await app.applyServerAddress(address))
            if !isInvalid {
                address = app.server.baseURL.absoluteString
            }
            isApplying = false
        }
    }
}

#Preview("Server settings") {
    NavigationStack {
        ServerSettingsView()
    }
    .environment(AppModel.preview())
}
