import SwiftUI

/// Works out how many stamps go in each row of a card.
enum StampGridLayout {
    static func columnCount(forTotal total: Int) -> Int {
        switch total {
        case ...6: max(total, 1)
        case 7...12: Int((Double(total) / 2).rounded(.up))
        default: Int((Double(total) / 3).rounded(.up))
        }
    }
}

/// The row of stamps on a loyalty card: filled ones in the accent color, empty ones outlined.
struct StampGridView: View {
    let total: Int
    let filled: Int
    let brand: Brand
    var spacing: CGFloat = 8
    var maximumStampSize: CGFloat = 64

    var body: some View {
        let columns = Array(
            repeating: GridItem(.flexible(minimum: 16, maximum: maximumStampSize), spacing: spacing),
            count: StampGridLayout.columnCount(forTotal: total))

        LazyVGrid(columns: columns, alignment: .leading, spacing: spacing) {
            ForEach(0..<max(total, 0), id: \.self) { index in
                StampView(isFilled: index < filled, isRewardSlot: index == total - 1, brand: brand)
            }
        }
        .animation(.spring(duration: 0.45, bounce: 0.35), value: filled)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(min(max(filled, 0), total)) of \(total) stamps")
    }
}

/// One stamp slot.
private struct StampView: View {
    let isFilled: Bool
    let isRewardSlot: Bool
    let brand: Brand

    var body: some View {
        ZStack {
            Circle()
                .fill(isFilled ? brand.accent : brand.foreground.opacity(0.1))
            if !isFilled {
                Circle()
                    .strokeBorder(
                        brand.foreground.opacity(0.3), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
            }
            Image(systemName: isFilled || !isRewardSlot ? brand.stampIcon.symbolName : "gift.fill")
                .resizable()
                .scaledToFit()
                .scaleEffect(0.48)
                .foregroundStyle(isFilled ? brand.onAccent : brand.foreground.opacity(isRewardSlot ? 0.6 : 0.22))
        }
        .aspectRatio(1, contentMode: .fit)
        .scaleEffect(isFilled ? 1 : 0.94)
    }
}

#Preview("Stamp grids") {
    VStack(spacing: 24) {
        ForEach(SampleData.businesses.prefix(4)) { business in
            StampGridView(total: business.program.stampsRequired, filled: 4, brand: business.brand)
                .padding()
                .background(business.brand.background, in: .rect(cornerRadius: 20))
        }
    }
    .padding()
}
