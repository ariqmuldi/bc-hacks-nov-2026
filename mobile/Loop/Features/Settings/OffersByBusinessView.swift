import SwiftUI

/// One switch per joined business for its promotional messages.
struct OffersByBusinessView: View {
    @Environment(AppModel.self) private var app
    @State private var errorMessage: String?
    @State private var updatingCardID: String?

    var body: some View {
        let cards = app.store.cards.sorted {
            $0.business.name.localizedCaseInsensitiveCompare($1.business.name) == .orderedAscending
        }

        List {
            Section {
                ForEach(cards) { card in
                    Toggle(
                        isOn: Binding(
                            get: { card.marketingOptIn },
                            set: { isOn in
                                setOffers(isOn, for: card)
                            })
                    ) {
                        HStack(spacing: 12) {
                            BrandLogoView(brand: card.business.brand, size: 36)
                            Text(card.business.name)
                        }
                    }
                    .disabled(updatingCardID == card.id)
                }
            } footer: {
                if let errorMessage {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                } else if !cards.isEmpty {
                    Text(
                        "Turning a business off stops its offers at the source. Stamp and reward updates still arrive.")
                }
            }
        }
        .overlay {
            if cards.isEmpty {
                ContentUnavailableView(
                    "No cards yet",
                    systemImage: "wallet.pass",
                    description: Text("Businesses you join will be listed here."))
            }
        }
        .navigationTitle("Offers by business")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func setOffers(_ isOn: Bool, for card: LoyaltyCard) {
        Task {
            updatingCardID = card.id
            defer { updatingCardID = nil }
            do {
                try await app.store.setMarketingOptIn(cardID: card.id, isOptedIn: isOn)
                errorMessage = nil
            } catch {
                errorMessage = error.localizedDescription
            }
        }
    }
}

#Preview("Offers by business") {
    NavigationStack {
        OffersByBusinessView()
    }
    .environment(AppModel.preview())
}
