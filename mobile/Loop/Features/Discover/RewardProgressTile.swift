import SwiftUI

/// A compact version of one of the user's cards, for the "Close to a reward" shelf.
struct RewardProgressTile: View {
    let card: LoyaltyCard

    private var brand: Brand { card.business.brand }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 10) {
                BrandLogoView(brand: brand, size: 36, style: .onBrand)
                Text(card.business.name)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(brand.foreground)
                    .lineLimit(1)
                Spacer(minLength: 0)
            }

            VStack(alignment: .leading, spacing: 6) {
                Text(headline)
                    .font(.headline)
                    .foregroundStyle(brand.foreground)
                    .lineLimit(2, reservesSpace: true)
                    .multilineTextAlignment(.leading)
                ProgressView(value: card.hasRewardReady ? 1 : card.progress)
                    .tint(brand.accent)
                    .background(brand.foreground.opacity(0.18), in: .capsule)
                Text("\(card.stamps) of \(card.stampsRequired) stamps")
                    .font(.caption)
                    .foregroundStyle(brand.label)
            }
        }
        .padding(14)
        .frame(width: 232, alignment: .leading)
        .background(brand.background.gradient, in: .rect(cornerRadius: 18, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .strokeBorder(.primary.opacity(0.08), lineWidth: 1)
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }

    private var headline: String {
        if card.hasRewardReady {
            return "\(card.rewards.first?.title ?? card.business.program.rewardTitle) is ready"
        }
        let stamps = card.stampsRemaining == 1 ? "1 more stamp" : "\(card.stampsRemaining) more stamps"
        return "\(stamps) for a \(card.business.program.rewardTitle.lowercased())"
    }
}

#Preview("Reward progress tiles") {
    ScrollView(.horizontal) {
        HStack(spacing: 14) {
            ForEach(SampleData.cards) { card in
                RewardProgressTile(card: card)
            }
        }
        .padding()
    }
}
