import Observation
import PassKit

/// Downloads a card's signed Apple Wallet pass and gets it ready to add.
@MainActor
@Observable
final class WalletPassModel {
    /// A downloaded pass, wrapped so it can drive a sheet.
    struct LoadedPass: Identifiable {
        let id = UUID()
        let pass: PKPass
    }

    private(set) var isLoading = false
    /// The pass waiting to be added. Drives the system "Add to Wallet" sheet.
    var loadedPass: LoadedPass?
    var errorMessage: String?

    func load(cardID: String, store: LoopStore) async {
        guard !isLoading else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }
        do {
            let data = try await store.passData(cardID: cardID)
            loadedPass = LoadedPass(pass: try PKPass(data: data))
        } catch let error as APIError {
            errorMessage = error.localizedDescription
        } catch {
            // PKPass rejects data that isn't a correctly signed pass.
            errorMessage = "That pass couldn't be opened."
        }
    }
}
