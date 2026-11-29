import SwiftUI

/// A message from a business, as shown in the inbox and on a card.
struct MessageRow: View {
    let message: LoopMessage
    /// The sender's brand, when the business is known. Draws its logo next to the message.
    var brand: Brand?
    var isUnread = false
    /// Set to `false` where the sender is already clear, to title the row by the kind of message instead.
    var showsSender = true

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            if let brand {
                BrandLogoView(brand: brand, size: 40)
            } else {
                Image(systemName: message.kind == .marketing ? "megaphone.fill" : "bell.fill")
                    .foregroundStyle(.tint)
                    .frame(width: 40, height: 40)
                    .background(.tint.opacity(0.14), in: .rect(cornerRadius: 10, style: .continuous))
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Text(message.sentAt, format: .relative(presentation: .named))
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Text(message.body)
                    .font(.subheadline)
                    .foregroundStyle(.primary.opacity(0.85))
                    .fixedSize(horizontal: false, vertical: true)
                if let offer = message.offer {
                    // A plain stack: inside a list, `Label` reserves a wide column for its icon.
                    HStack(spacing: 4) {
                        Image(systemName: offer.kind.symbolName)
                            .accessibilityHidden(true)
                        Text(offer.title)
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.tint)
                    .padding(.top, 1)
                }
            }
            if isUnread {
                Circle()
                    .fill(.tint)
                    .frame(width: 9, height: 9)
                    .padding(.top, 6)
                    .accessibilityLabel("Unread")
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var title: String {
        if showsSender {
            return message.businessName
        }
        return message.kind == .marketing ? "Offer" : "Update"
    }
}

#Preview("Messages") {
    List(SampleData.messages) { message in
        MessageRow(
            message: message,
            brand: SampleData.businesses.first { $0.id == message.businessID }?.brand,
            isUnread: message.id == SampleData.messages.first?.id)
    }
}
