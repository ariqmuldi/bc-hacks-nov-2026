import PassKit
import SwiftUI

/// Offers "Add to Apple Wallet" when the server can sign passes. Otherwise it says where the card lives.
struct WalletPassSection: View {
    let card: LoyaltyCard
    let store: LoopStore

    @State private var model = WalletPassModel()

    var body: some View {
        @Bindable var model = model

        if card.walletPassAvailable, PKAddPassesViewController.canAddPasses() {
            VStack(spacing: 8) {
                AddToWalletButton {
                    Task {
                        await model.load(cardID: card.id, store: store)
                    }
                }
                .frame(height: 48)
                .frame(maxWidth: 280)
                .opacity(model.isLoading ? 0.5 : 1)
                .overlay {
                    if model.isLoading {
                        ProgressView()
                    }
                }
                .accessibilityLabel("Add to Apple Wallet")
                if let errorMessage = model.errorMessage {
                    Text(errorMessage)
                        .font(.footnote)
                        .foregroundStyle(.red)
                        .multilineTextAlignment(.center)
                }
            }
            .frame(maxWidth: .infinity)
            .sheet(item: $model.loadedPass) { loaded in
                AddPassSheet(pass: loaded.pass)
                    .ignoresSafeArea()
            }
        } else {
            Label {
                Text("This card lives in the Loop app. Show its code at the counter to collect stamps.")
            } icon: {
                Image(systemName: "iphone")
            }
            .font(.footnote)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

#Preview("Wallet pass section") {
    if let card = SampleData.cards.first {
        let app = AppModel.preview()
        WalletPassSection(card: card, store: app.store)
            .padding()
    }
}
