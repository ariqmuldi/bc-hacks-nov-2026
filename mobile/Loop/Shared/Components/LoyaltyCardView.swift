import SwiftUI

/// A loyalty card drawn the way it looks in a wallet: brand colors, stamps and the next reward.
struct LoyaltyCardView: View {
    let business: BusinessSummary
    let brand: Brand
    let isVip: Bool
    let stamps: Int
    let rewardsAvailable: Int

    /// The user's card, in its own design. `stamps` overrides the count, for animating a tap.
    init(card: LoyaltyCard, stamps: Int? = nil) {
        business = card.business
        brand = card.brand
        isVip = card.isVip
        self.stamps = stamps ?? card.stamps
        rewardsAvailable = card.rewardsAvailable
    }

    /// A card for a business the user hasn't joined, to preview the program.
    init(business: BusinessSummary, stamps: Int = 0, rewardsAvailable: Int = 0) {
        self.business = business
        brand = business.brand
        isVip = false
        self.stamps = stamps
        self.rewardsAvailable = rewardsAvailable
    }

    private var stampsRequired: Int { business.program.stampsRequired }
    private var stampsRemaining: Int { max(stampsRequired - stamps, 0) }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center, spacing: 12) {
                BrandLogoView(brand: brand, size: 42, style: .onBrand)
                VStack(alignment: .leading, spacing: 2) {
                    Text(business.name)
                        .font(.headline)
                        .foregroundStyle(brand.foreground)
                        .lineLimit(1)
                    HStack(spacing: 6) {
                        if isVip {
                            VipBadge(brand: brand)
                        }
                        Text(business.program.name)
                            .font(.caption)
                            .foregroundStyle(brand.label)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 0) {
                    Text("STAMPS")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(brand.label)
                    Text("\(stamps)/\(stampsRequired)")
                        .font(.title3.weight(.bold))
                        .monospacedDigit()
                        .foregroundStyle(brand.foreground)
                        .contentTransition(.numericText())
                }
            }

            StampGridView(total: stampsRequired, filled: stamps, brand: brand)

            CardFooter(
                brand: brand,
                rewardTitle: business.program.rewardTitle,
                stampsRemaining: stampsRemaining,
                rewardsAvailable: rewardsAvailable)
        }
        .padding(18)
        .background {
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(brand.background.gradient)
        }
        .overlay {
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .strokeBorder(.primary.opacity(0.08), lineWidth: 1)
        }
        .shadow(color: .black.opacity(0.14), radius: 10, y: 5)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibilityText)
    }

    private var accessibilityText: String {
        var parts = [
            "\(business.name) \(isVip ? "VIP " : "")\(business.program.name)", "\(stamps) of \(stampsRequired) stamps",
        ]
        if rewardsAvailable > 0 {
            parts.append(rewardsAvailable == 1 ? "1 reward ready" : "\(rewardsAvailable) rewards ready")
        } else {
            parts.append("\(stampsRemaining) more for \(business.program.rewardTitle)")
        }
        return parts.joined(separator: ", ")
    }
}

/// Marks a VIP card, in the card's own accent color.
private struct VipBadge: View {
    let brand: Brand

    var body: some View {
        Label("VIP", systemImage: "crown.fill")
            .font(.caption2.weight(.bold))
            .foregroundStyle(brand.onAccent)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(brand.accent, in: .capsule)
    }
}

/// The line under the stamps: either what's left to earn or a reward-ready badge.
private struct CardFooter: View {
    let brand: Brand
    let rewardTitle: String
    let stampsRemaining: Int
    let rewardsAvailable: Int

    var body: some View {
        HStack(spacing: 8) {
            if rewardsAvailable > 0 {
                Label(
                    rewardsAvailable == 1 ? "Reward ready" : "\(rewardsAvailable) rewards ready",
                    systemImage: "gift.fill"
                )
                .font(.footnote.weight(.semibold))
                .foregroundStyle(brand.onAccent)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(brand.accent, in: .capsule)
                Text(rewardTitle)
                    .font(.footnote)
                    .foregroundStyle(brand.label)
                    .lineLimit(1)
            } else {
                Text(progressText)
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(brand.foreground.opacity(0.92))
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
        }
    }

    private var progressText: String {
        if stampsRemaining == 0 {
            return "Card full. \(rewardTitle) on your next visit."
        }
        return "\(stampsRemaining) more for \(rewardTitle.prefix(1).lowercased() + rewardTitle.dropFirst())"
    }
}

#Preview("Cards") {
    ScrollView {
        VStack(spacing: 20) {
            ForEach(SampleData.cards) { card in
                LoyaltyCardView(card: card)
            }
        }
        .padding()
    }
}
