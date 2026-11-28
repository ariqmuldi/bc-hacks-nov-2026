import SwiftUI

/// One line of a card's history.
struct ActivityRow: View {
    let item: ActivityItem

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: item.type.symbolName)
                .font(.subheadline)
                .foregroundStyle(.tint)
                .frame(width: 32, height: 32)
                .background(.tint.opacity(0.14), in: .circle)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 1) {
                Text(item.title)
                    .font(.subheadline.weight(.medium))
                if let detail = item.detail {
                    Text(detail)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 8)
            Text(item.occurredAt, format: .relative(presentation: .named))
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview("Activity") {
    List(SampleData.cardDetails.first?.activity ?? []) { item in
        ActivityRow(item: item)
    }
}
