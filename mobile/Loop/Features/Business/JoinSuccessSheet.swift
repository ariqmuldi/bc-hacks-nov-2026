import SwiftUI

/// Confirms a new card right after joining, with the welcome stamp landing on it.
struct JoinSuccessSheet: View {
    let card: LoyaltyCard
    let store: LoopStore

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var shownStamps = 0

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                Image(systemName: "checkmark.seal.fill")
                    .font(.system(size: 56))
                    .foregroundStyle(.green)
                    .symbolEffect(.bounce, value: shownStamps)
                    .accessibilityHidden(true)
                VStack(spacing: 6) {
                    Text("You're in!")
                        .font(.largeTitle.weight(.bold))
                    Text(welcomeText)
                        .font(.body)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
                LoyaltyCardView(business: card.business, stamps: shownStamps, rewardsAvailable: card.rewardsAvailable)
                WalletPassSection(card: card, store: store)
                VStack(spacing: 10) {
                    Button {
                        dismiss()
                        app.router.showCard(id: card.id)
                    } label: {
                        Text("View my card")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 28)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    Button("Done") {
                        dismiss()
                    }
                    .padding(.vertical, 6)
                }
            }
            .padding(24)
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .sensoryFeedback(.success, trigger: shownStamps)
        .task {
            // Let the sheet settle, then drop the stamps in so the user sees them arrive.
            try? await Task.sleep(for: .milliseconds(450))
            shownStamps = card.stamps
        }
    }

    private var welcomeText: String {
        let program = card.business.program
        if card.stamps > 0 {
            let stamps = card.stamps == 1 ? "a welcome stamp" : "\(card.stamps) welcome stamps"
            return "Your \(program.name) from \(card.business.name) starts with \(stamps)."
        }
        return "Your \(program.name) from \(card.business.name) is ready for its first stamp."
    }
}

#Preview("Join success") {
    if let card = SampleData.cards.last {
        let app = AppModel.preview()
        Color.clear
            .sheet(isPresented: .constant(true)) {
                JoinSuccessSheet(card: card, store: app.store)
            }
            .environment(app)
    }
}
