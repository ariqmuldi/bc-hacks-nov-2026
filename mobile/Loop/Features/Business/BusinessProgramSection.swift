import SwiftUI

/// The loyalty program on a business page: the user's card if they've joined, otherwise how to join.
struct BusinessProgramSection: View {
    let business: BusinessSummary
    /// The user's card at this business, when they have one.
    let card: LoyaltyCard?
    @Bindable var model: BusinessDetailViewModel

    var body: some View {
        if let card {
            VStack(alignment: .leading, spacing: 10) {
                NavigationLink(value: Route.card(id: card.id)) {
                    LoyaltyCardView(card: card)
                }
                .buttonStyle(.plain)
                .accessibilityHint("Opens your card")
                Text("You're a member. Open your card to show its code at the counter.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        } else {
            VStack(alignment: .leading, spacing: 14) {
                LoyaltyCardView(business: business)
                Text(business.program.summary)
                    .font(.headline)
                Toggle(isOn: $model.wantsOffers) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Send me offers from \(business.name)")
                            .font(.subheadline.weight(.medium))
                        Text("Stamp and reward updates always arrive. You can turn offers off any time.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
                Button {
                    Task {
                        await model.join()
                    }
                } label: {
                    Group {
                        if model.isJoining {
                            ProgressView()
                        } else {
                            Text("Join \(business.program.name)")
                        }
                    }
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 28)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(model.isJoining)
                Text("Free to join. No account needed.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
            }
        }
    }
}

#Preview("Not joined") {
    if let business = SampleData.businesses.first(where: { !$0.isMember }) {
        let app = AppModel.preview()
        NavigationStack {
            ScrollView {
                BusinessProgramSection(
                    business: business,
                    card: nil,
                    model: BusinessDetailViewModel(businessID: business.id, store: app.store)
                )
                .padding()
            }
        }
        .environment(app)
    }
}
