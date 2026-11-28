import SwiftUI

/// Shown when the app opens a tap link: sends it to the server and animates the result.
struct TapResultSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var model: TapViewModel

    init(url: URL, store: LoopStore) {
        _model = State(initialValue: TapViewModel(url: url, store: store))
    }

    var body: some View {
        Group {
            switch model.phase {
            case .submitting:
                VStack(spacing: 16) {
                    ProgressView()
                        .controlSize(.large)
                    Text("Checking your tap")
                        .font(.headline)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            case .finished(let result):
                TapOutcomeView(
                    result: result,
                    stampsBeforeTap: model.stampsBeforeTap,
                    // On sample data the server's message already says why; advice about staff would mislead.
                    showsDetail: app.store.source != .sample,
                    onChoose: { action in
                        Task {
                            await model.complete(action)
                        }
                    },
                    onFinish: { cardID in
                        dismiss()
                        if let cardID {
                            app.router.showCard(id: cardID)
                        }
                    })
            case .failed(let message):
                ContentUnavailableView {
                    Label("Couldn't send your tap", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(message)
                } actions: {
                    Button("Try again") {
                        Task {
                            await model.submit()
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    Button("Close") {
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .task {
            await model.submit()
        }
    }
}

/// The animated result of a tap.
private struct TapOutcomeView: View {
    let result: TapResult
    let stampsBeforeTap: Int
    let showsDetail: Bool
    /// Called when a reward is waiting and the user picked what to do with this visit.
    let onChoose: (TapResult.Completion) -> Void
    /// Called to close the sheet. Passes a card ID when the user asked to see their card.
    let onFinish: (String?) -> Void

    @State private var shownStamps: Int
    @State private var hasAppeared = false

    init(
        result: TapResult, stampsBeforeTap: Int, showsDetail: Bool,
        onChoose: @escaping (TapResult.Completion) -> Void, onFinish: @escaping (String?) -> Void
    ) {
        self.result = result
        self.stampsBeforeTap = stampsBeforeTap
        self.showsDetail = showsDetail
        self.onChoose = onChoose
        self.onFinish = onFinish
        _shownStamps = State(initialValue: stampsBeforeTap)
    }

    /// True while the server is waiting for "use it now" or "save it".
    private var isAwaitingChoice: Bool {
        result.outcome == .rewardAvailable && result.tapSession != nil
    }

    var body: some View {
        let presentation = TapOutcomePresentation(result: result)

        ScrollView {
            VStack(spacing: 18) {
                Image(systemName: presentation.symbolName)
                    .font(.system(size: 64))
                    .foregroundStyle(color(for: presentation.tone))
                    .scaleEffect(hasAppeared ? 1 : 0.4)
                    .opacity(hasAppeared ? 1 : 0)
                    .accessibilityHidden(true)
                VStack(spacing: 6) {
                    Text(presentation.title)
                        .font(.largeTitle.weight(.bold))
                        .multilineTextAlignment(.center)
                    Text(result.message)
                        .font(.title3)
                        .multilineTextAlignment(.center)
                    if showsDetail, let detail = presentation.detail {
                        Text(detail)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                    }
                }
                if result.outcome == .redeemed {
                    RedemptionProof()
                }
                if let card = result.card {
                    LoyaltyCardView(
                        business: card.business, stamps: shownStamps, rewardsAvailable: card.rewardsAvailable
                    )
                    .padding(.top, 4)
                }
                VStack(spacing: 10) {
                    if isAwaitingChoice {
                        Button {
                            onChoose(.redeem)
                        } label: {
                            Text("Use my reward now")
                                .font(.headline)
                                .frame(maxWidth: .infinity, minHeight: 28)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                        Button {
                            onChoose(.stamp)
                        } label: {
                            Text("Save it and collect a stamp")
                                .font(.headline)
                                .frame(maxWidth: .infinity, minHeight: 28)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.large)
                    } else if let card = result.card {
                        Button {
                            onFinish(card.id)
                        } label: {
                            Text("View my card")
                                .font(.headline)
                                .frame(maxWidth: .infinity, minHeight: 28)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                    }
                    Button(isAwaitingChoice ? "Not now" : "Done") {
                        onFinish(nil)
                    }
                    .padding(.vertical, 6)
                }
            }
            .padding(24)
        }
        .sensoryFeedback(trigger: hasAppeared) { _, _ in
            switch presentation.tone {
            case .success: .success
            case .warning: .warning
            case .failure: .error
            }
        }
        .task {
            withAnimation(.spring(duration: 0.5, bounce: 0.45)) {
                hasAppeared = true
            }
            // Let the card settle before the new stamps drop in.
            try? await Task.sleep(for: .milliseconds(500))
            shownStamps = result.card?.stamps ?? stampsBeforeTap
        }
    }

    private func color(for tone: TapOutcomePresentation.Tone) -> Color {
        switch tone {
        case .success: .green
        case .warning: .orange
        case .failure: .red
        }
    }
}

/// A ticking clock under a redemption, so staff can tell a live screen from a screenshot.
private struct RedemptionProof: View {
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            Label {
                Text("Live · \(context.date, format: .dateTime.hour().minute().second())")
                    .font(.headline.monospacedDigit())
            } icon: {
                Image(systemName: "clock.badge.checkmark")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(.green.opacity(0.15), in: Capsule())
            .accessibilityLabel("Redeemed just now. Live clock.")
        }
    }
}

#Preview("Tap, stamped") {
    let app = AppModel.preview()
    return Color.clear
        .sheet(isPresented: .constant(true)) {
            if let url = URL(string: "https://loop.example/t/k_demo?k=abc") {
                TapResultSheet(url: url, store: app.store)
            }
        }
        .environment(app)
}
