import SwiftUI

/// A reward the user has earned and can use on their next visit.
struct RewardRow: View {
    let reward: Reward

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: "gift.fill")
                .font(.headline)
                .foregroundStyle(.white)
                .frame(width: 40, height: 40)
                .background(.green, in: .circle)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(reward.title)
                    .font(.subheadline.weight(.semibold))
                Text("\(MoneyFormatting.text(forCents: reward.valueCents)) value")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                RewardExpiryText(expiresAt: reward.expiresAt)
                    .font(.footnote)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

/// "Expires in 12 days", in orange when it's soon. Shows nothing for rewards that never expire.
private struct RewardExpiryText: View {
    let expiresAt: Date?

    var body: some View {
        if let expiresAt {
            let isSoon = expiresAt.timeIntervalSinceNow < 7 * 86_400
            if expiresAt > .now {
                Text("Expires \(expiresAt, format: .relative(presentation: .named))")
                    .foregroundStyle(isSoon ? Color.orange : Color.secondary)
            } else {
                Text("Expired")
                    .foregroundStyle(.red)
            }
        }
    }
}

#Preview("Reward rows") {
    List(SampleData.cards.flatMap(\.rewards)) { reward in
        RewardRow(reward: reward)
    }
}
