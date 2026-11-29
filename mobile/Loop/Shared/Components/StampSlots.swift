import SwiftUI

/// One stamp on a card: the emoji in full colour once it's collected, a faint grey ghost of it until then.
struct StampSlot: View {
    let emoji: String
    var isCollected = false
    var size: CGFloat = 26

    var body: some View {
        Text(emoji)
            .font(.system(size: size * 0.8))
            .saturation(isCollected ? 1 : 0)
            .opacity(isCollected ? 1 : 0.22)
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

/// A stamp card at a glance, for tiles and rows: the stamp, how many to collect, and what they earn.
/// Reads as "🍕 ×6 → Free slice".
struct StampGoal: View {
    let business: BusinessSummary
    var slotSize: CGFloat = 24

    var body: some View {
        let program = business.program
        HStack(spacing: 5) {
            StampSlot(emoji: StampEmoji.emoji(for: business), isCollected: true, size: slotSize)
            Text("×\(program.stampsRequired)")
                .font(.footnote.weight(.semibold))
                .monospacedDigit()
            Image(systemName: "arrow.right")
                .font(.caption2.weight(.semibold))
                .foregroundStyle(.tertiary)
            Text(program.rewardTitle)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Collect \(program.stampsRequired) stamps: \(program.rewardTitle)")
    }
}

/// Every stamp on a card, like a paper stamp card: collected ones in colour, the rest as faint ghosts.
/// Up to six sit in one row; longer cards split into two even rows.
struct StampSlots: View {
    let emoji: String
    let collected: Int
    let required: Int
    var slotSize: CGFloat = 34

    var body: some View {
        let count = max(required, 1)
        let perRow = count <= 6 ? count : (count + 1) / 2
        let rows = stride(from: 0, to: count, by: perRow).map { Array($0..<min($0 + perRow, count)) }

        VStack(alignment: .leading, spacing: 8) {
            ForEach(rows, id: \.self) { row in
                HStack(spacing: 8) {
                    ForEach(row, id: \.self) { index in
                        StampSlot(emoji: emoji, isCollected: index < collected, size: slotSize)
                    }
                }
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(min(collected, required)) of \(required) stamps")
    }
}

#Preview("Stamps") {
    VStack(alignment: .leading, spacing: 24) {
        StampGoal(business: SampleData.businesses[0])
        StampSlots(emoji: "🧋", collected: 2, required: 8)
        StampSlots(emoji: "🍕", collected: 0, required: 6)
        StampSlots(emoji: "☕️", collected: 7, required: 10)
    }
    .padding()
}
