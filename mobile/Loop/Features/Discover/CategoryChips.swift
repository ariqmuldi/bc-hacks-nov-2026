import SwiftUI

/// Category filters for the places nearby: All, then one chip for each category that has a place.
/// Tapping the selected chip again goes back to All.
struct CategoryChips: View {
    let categories: [BusinessCategory]
    @Binding var selection: BusinessCategory?
    /// The padding of the section around the chips, so they can scroll edge to edge.
    var edgeInset: CGFloat = 20

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                CategoryChip(title: "All", emoji: nil, isSelected: selection == nil) {
                    selection = nil
                }
                ForEach(categories) { category in
                    CategoryChip(
                        title: category.displayName, emoji: StampEmoji.emoji(for: category),
                        isSelected: selection == category
                    ) {
                        selection = selection == category ? nil : category
                    }
                }
            }
        }
        .scrollIndicators(.hidden)
        .contentMargins(.horizontal, edgeInset, for: .scrollContent)
        .padding(.horizontal, -edgeInset)
        .sensoryFeedback(.selection, trigger: selection)
    }
}

/// One filter chip: filled when selected, a soft grey otherwise.
private struct CategoryChip: View {
    let title: String
    let emoji: String?
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if let emoji {
                    Text(emoji)
                        .accessibilityHidden(true)
                }
                Text(title)
                    .fontWeight(.medium)
            }
            .font(.subheadline)
            .foregroundStyle(isSelected ? Color(.systemBackground) : Color.primary)
            .padding(.horizontal, 14)
            .frame(minHeight: 36)
            .background {
                Capsule().fill(isSelected ? Color(.label) : Color(.secondarySystemFill))
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

#Preview("Category chips") {
    @Previewable @State var selection: BusinessCategory?
    CategoryChips(categories: [.coffee, .bubbleTea, .bakery, .restaurant, .barber], selection: $selection)
        .padding(.horizontal, 20)
}
