import SwiftUI

/// A horizontally scrolling row of category filters. Tapping the selected chip clears it.
struct CategoryChipBar: View {
    @Binding var selection: BusinessCategory?
    /// The categories to offer, in display order.
    let categories: [BusinessCategory]

    var body: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                CategoryChip(title: "All", symbolName: "square.grid.2x2.fill", isSelected: selection == nil) {
                    selection = nil
                }
                ForEach(categories) { category in
                    CategoryChip(
                        title: category.displayName,
                        symbolName: category.symbolName,
                        isSelected: selection == category
                    ) {
                        selection = selection == category ? nil : category
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 2)
        }
        .scrollIndicators(.hidden)
        .sensoryFeedback(.selection, trigger: selection)
    }
}

private struct CategoryChip: View {
    let title: String
    let symbolName: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: symbolName)
                .font(.subheadline.weight(.medium))
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .foregroundStyle(isSelected ? AnyShapeStyle(.white) : AnyShapeStyle(.primary))
                .background(
                    isSelected ? AnyShapeStyle(.tint) : AnyShapeStyle(.thickMaterial), in: .capsule)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }
}

#Preview("Category chips") {
    @Previewable @State var selection: BusinessCategory? = .coffee
    CategoryChipBar(selection: $selection, categories: [.coffee, .bubbleTea, .bakery, .restaurant, .barber])
}
