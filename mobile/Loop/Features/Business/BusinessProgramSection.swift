import SwiftUI

/// The loyalty program on a business page: your progress and code if you've joined, otherwise how to join.
struct BusinessProgramCard: View {
    let business: BusinessSummary
    /// The user's card at this business, when they have one.
    let card: LoyaltyCard?
    @Bindable var model: BusinessDetailViewModel

    var body: some View {
        GlassCard {
            if let card {
                MemberProgress(card: card)
            } else {
                JoinProgram(business: business, model: model)
            }
        }
    }
}

/// Where the user is on their card, and the code to show at the counter.
private struct MemberProgress: View {
    let card: LoyaltyCard

    var body: some View {
        let program = card.business.program
        let reward = card.rewards.first?.title ?? program.rewardTitle

        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(card.hasRewardReady ? "Ready to use" : "Your card")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(card.hasRewardReady ? Color.green : Color.secondary)
                Spacer()
                Text("\(card.stamps) of \(card.stampsRequired)")
                    .font(.subheadline)
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }
            Text(card.hasRewardReady ? reward : progressText(reward: program.rewardTitle))
                .font(.title3.weight(.semibold))
            HStack(spacing: 4) {
                ForEach(0..<max(card.stampsRequired, 1), id: \.self) { index in
                    Capsule()
                        .fill(index < card.stamps ? card.business.brand.background : Color.primary.opacity(0.12))
                        .frame(height: 6)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(card.stamps) of \(card.stampsRequired) stamps")
            NavigationLink(value: Route.card(id: card.id)) {
                Text("Show code")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PillButtonStyle(isProminent: true, height: 46))
            .padding(.top, 2)
        }
    }

    private func progressText(reward: String) -> String {
        let lowered = reward.prefix(1).lowercased() + reward.dropFirst()
        let remaining = card.stampsRemaining
        return remaining == 1 ? "1 more for a \(lowered)" : "\(remaining) more for a \(lowered)"
    }
}

/// The program's deal and a one-tap join.
private struct JoinProgram: View {
    let business: BusinessSummary
    @Bindable var model: BusinessDetailViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(business.program.name)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
            Text(business.program.summary)
                .font(.title3.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
            Toggle(isOn: $model.wantsOffers) {
                Text("Send me offers from \(business.name)")
                    .font(.subheadline)
            }
            Button {
                Task {
                    await model.join()
                }
            } label: {
                Group {
                    if model.isJoining {
                        ProgressView()
                    } else {
                        Text("Join, it's free")
                    }
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PillButtonStyle(isProminent: true, height: 46))
            .disabled(model.isJoining)
            Text("No account needed. Stamp and reward updates always arrive.")
                .font(.caption)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
        }
    }
}
