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
                Text(card.hasRewardReady ? reward : program.rewardTitle)
                    .font(.title3.weight(.semibold))
                Spacer()
                Text(card.hasRewardReady ? "Ready" : "\(card.stampsRemaining) to go")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(card.hasRewardReady ? Color.green : Color.secondary)
            }
            StampSlots(
                emoji: StampEmoji.emoji(for: card.business), collected: card.stamps,
                required: card.stampsRequired)
            NavigationLink(value: Route.card(id: card.id)) {
                Text("Show code")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PillButtonStyle(isProminent: true, height: 46))
            .padding(.top, 2)
        }
    }
}

/// The program's deal and a one-tap join.
private struct JoinProgram: View {
    let business: BusinessSummary
    @Bindable var model: BusinessDetailViewModel

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(business.program.rewardTitle)
                    .font(.title3.weight(.semibold))
                Spacer()
                Text("×\(business.program.stampsRequired)")
                    .font(.subheadline.weight(.medium))
                    .monospacedDigit()
                    .foregroundStyle(.secondary)
            }
            StampSlots(
                emoji: StampEmoji.emoji(for: business), collected: 0, required: business.program.stampsRequired)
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
