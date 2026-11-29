import SwiftUI

/// One of the user's cards: the code to show at the counter, rewards, history and settings.
struct CardDetailView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var model: CardDetailViewModel
    @State private var isConfirmingLeave = false

    init(cardID: String, store: LoopStore) {
        _model = State(initialValue: CardDetailViewModel(cardID: cardID, store: store))
    }

    var body: some View {
        @Bindable var model = model
        let card = app.store.card(id: model.cardID)

        Group {
            if let card {
                CardDetailContent(card: card, model: model, isConfirmingLeave: $isConfirmingLeave)
            } else if app.store.hasLoaded {
                ContentUnavailableView(
                    "Card not found",
                    systemImage: "wallet.pass",
                    description: Text("This card is no longer on this device."))
            } else {
                ProgressView()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task(id: CardProgress(stamps: card?.stamps, rewardsAvailable: card?.rewardsAvailable)) {
            // Runs on first appearance and again whenever a stamp or reward lands, so the history keeps up.
            await model.load()
        }
        .onChange(of: model.hasLeft) { _, hasLeft in
            if hasLeft {
                dismiss()
            }
        }
        .confirmationDialog(
            "Leave \(card?.business.program.name ?? "this program")?",
            isPresented: $isConfirmingLeave,
            titleVisibility: .visible
        ) {
            Button("Leave program", role: .destructive) {
                Task {
                    await model.leave()
                }
            }
        } message: {
            Text("Your stamps and any unused rewards at \(card?.business.name ?? "this business") will be lost.")
        }
        .alert(
            "That didn't work",
            isPresented: Binding(
                get: { model.actionErrorMessage != nil },
                set: { isPresented in
                    if !isPresented {
                        model.actionErrorMessage = nil
                    }
                })
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.actionErrorMessage ?? "")
        }
    }
}

/// The parts of a card that change at the counter. A change means the history is out of date.
private struct CardProgress: Equatable {
    let stamps: Int?
    let rewardsAvailable: Int?
}

/// The scrolling body of the card screen.
private struct CardDetailContent: View {
    @Environment(AppModel.self) private var app
    let card: LoyaltyCard
    let model: CardDetailViewModel
    @Binding var isConfirmingLeave: Bool

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                LoyaltyCardView(card: card)
                CardStatsRow(card: card)

                if !card.rewards.isEmpty {
                    SectionCard(title: card.rewards.count == 1 ? "Reward ready" : "Rewards ready") {
                        ForEach(card.rewards) { reward in
                            RewardRow(reward: reward)
                        }
                        Text("To use a reward, ask staff to tap your phone or scan the code below.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                ScanCodeSection(scanCode: card.scanCode)

                if let offer = card.activeOffer {
                    SectionCard(title: "Offer") {
                        OfferRow(offer: offer)
                    }
                }

                if let referral = card.shareableReferral {
                    InviteFriendSection(card: card, referral: referral)
                }

                SectionCard {
                    WalletPassSection(card: card, store: app.store)
                }

                CardHistorySection(model: model)

                if !model.messages.isEmpty {
                    SectionCard(title: "Messages") {
                        ForEach(model.messages.prefix(5)) { message in
                            MessageRow(message: message, showsSender: false)
                            if message.id != model.messages.prefix(5).last?.id {
                                Divider()
                            }
                        }
                    }
                }

                CardSettingsSection(card: card, model: model, isConfirmingLeave: $isConfirmingLeave)
            }
            .padding(16)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(card.business.name)
        .dataSourceBanner()
        .refreshable {
            await app.refresh()
            await model.load()
        }
    }
}

/// Visits, savings and how long the user has been a member.
private struct CardStatsRow: View {
    let card: LoyaltyCard

    var body: some View {
        HStack(spacing: 0) {
            stat(value: "\(card.lifetimeVisits)", label: card.lifetimeVisits == 1 ? "Visit" : "Visits")
            Divider()
            stat(value: MoneyFormatting.text(forCents: card.totalSavedCents), label: "Saved")
            Divider()
            stat(value: card.joinedAt.formatted(.dateTime.month(.abbreviated).year()), label: "Member since")
        }
        .padding(.vertical, 12)
        .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 18, style: .continuous))
    }

    private func stat(value: String, label: String) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.headline)
                .monospacedDigit()
            Text(label)
                .font(.caption)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }
}

/// The card's recent activity, or why it couldn't be loaded.
private struct CardHistorySection: View {
    let model: CardDetailViewModel

    var body: some View {
        SectionCard(title: "Activity") {
            switch model.phase {
            case .loading where model.activity.isEmpty:
                ProgressView()
                    .frame(maxWidth: .infinity)
            case .unavailable(let message) where model.activity.isEmpty:
                Label(message, systemImage: "exclamationmark.triangle")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            default:
                if model.activity.isEmpty {
                    Text("Your stamps and rewards will be listed here.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(model.activity.prefix(12)) { item in
                        ActivityRow(item: item)
                    }
                }
            }
        }
    }
}

/// Per-card settings: offers on or off, links, and leaving the program.
private struct CardSettingsSection: View {
    @Environment(AppModel.self) private var app
    let card: LoyaltyCard
    let model: CardDetailViewModel
    @Binding var isConfirmingLeave: Bool

    var body: some View {
        SectionCard(title: "Card settings") {
            Toggle(
                isOn: Binding(
                    get: { card.marketingOptIn },
                    set: { isOn in
                        Task {
                            await model.setOffers(isOn: isOn)
                        }
                    })
            ) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Offers from \(card.business.name)")
                        .font(.subheadline.weight(.medium))
                    Text("Stamp and reward updates always arrive.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .disabled(model.isUpdatingOffers)

            Divider()
            NavigationLink(value: Route.business(id: card.businessID)) {
                Label("About \(card.business.name)", systemImage: "storefront")
                    .font(.subheadline)
            }

            if app.store.source == .live, let url = card.webCardURL {
                Divider()
                Link(destination: url) {
                    Label("View this card in your browser", systemImage: "safari")
                        .font(.subheadline)
                }
            }

            Divider()
            Button("Leave program", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                isConfirmingLeave = true
            }
            .font(.subheadline)
            .disabled(model.isLeaving)
        }
    }
}

#Preview("Card detail") {
    let app = AppModel.preview()
    return NavigationStack {
        CardDetailView(cardID: "crd_library_cafe", store: app.store)
            .loopRouteDestinations()
    }
    .environment(app)
}

#Preview("Card detail, offer, no invites") {
    // Tidewater Tea has an offer on and referrals off.
    let app = AppModel.preview()
    return NavigationStack {
        CardDetailView(cardID: "crd_tidewater_tea", store: app.store)
            .loopRouteDestinations()
    }
    .environment(app)
}
