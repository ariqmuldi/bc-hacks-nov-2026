import SwiftUI

/// A plain-language summary of what the app stores and shares.
struct PrivacyView: View {
    var body: some View {
        List {
            Section("What Loop knows about you") {
                PrivacyPoint(
                    symbolName: "person.crop.circle.badge.questionmark",
                    title: "No account, no name",
                    text: "This install gets an anonymous ID. Loop doesn't ask for your name, email or phone number.")
                PrivacyPoint(
                    symbolName: "wallet.pass",
                    title: "Your cards",
                    text: "The server keeps your cards, stamps, rewards and the messages businesses send you.")
            }
            Section("Location") {
                PrivacyPoint(
                    symbolName: "location",
                    title: "It stays on your phone",
                    text: "Distances and nearby alerts are worked out on this device. "
                        + "Your location is never sent to Loop's servers or to any business.")
            }
            Section("What businesses see") {
                PrivacyPoint(
                    symbolName: "storefront",
                    title: "Only their own customers",
                    text: "A business you've joined sees your visits and rewards with them. "
                        + "It can't see where else you have cards.")
                PrivacyPoint(
                    symbolName: "megaphone",
                    title: "Offers are your choice",
                    text: "You can turn offers off for any business and keep collecting stamps there.")
            }
            Section("Your controls") {
                PrivacyPoint(
                    symbolName: "rectangle.portrait.and.arrow.right",
                    title: "Leave a program",
                    text: "Open a card and choose Leave program to remove it.")
                PrivacyPoint(
                    symbolName: "trash",
                    title: "Erase this device",
                    text: "Reset app data in Settings removes everything Loop stored on this phone.")
            }
        }
        .navigationTitle("Privacy")
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct PrivacyPoint: View {
    let symbolName: String
    let title: String
    let text: String

    var body: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                Text(text)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        } icon: {
            Image(systemName: symbolName)
                .foregroundStyle(.tint)
        }
        .accessibilityElement(children: .combine)
    }
}

#Preview("Privacy") {
    NavigationStack {
        PrivacyView()
    }
}
