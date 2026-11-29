import SwiftUI

/// First-launch introduction. Explains what Loop is, then explains each permission before asking for it.
struct OnboardingView: View {
    enum Step: Int, CaseIterable {
        case welcome
        case howItWorks
        case location
        case notifications
    }

    @Environment(AppModel.self) private var app
    @State private var step: Step = .welcome
    @State private var isRequestingNotifications = false

    var body: some View {
        VStack(spacing: 0) {
            GeometryReader { proxy in
                ScrollView {
                    page
                        .padding(.horizontal, 28)
                        .padding(.vertical, 24)
                        // Short pages sit in the middle; tall ones (large text sizes) scroll.
                        .frame(maxWidth: .infinity, minHeight: proxy.size.height)
                        .id(step)
                        .transition(.asymmetric(insertion: .push(from: .trailing), removal: .opacity))
                }
                .scrollBounceBehavior(.basedOnSize)
            }

            VStack(spacing: 14) {
                StepDots(current: step.rawValue, count: Step.allCases.count)
                actions
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 16)
        }
        .background(Color(.systemBackground))
        .onChange(of: app.location.authorization) { _, authorization in
            // The system location prompt was answered, either way, so move on.
            if step == .location, authorization != .notDetermined {
                advance()
            }
        }
    }

    // MARK: - Pages

    @ViewBuilder private var page: some View {
        switch step {
        case .welcome:
            OnboardingPage(
                title: "Every local loyalty card, in one place",
                message: "Collect stamps at the cafés, bakeries and shops around you. No paper cards to lose."
            ) {
                OnboardingCardFan()
            }
        case .howItWorks:
            OnboardingPage(title: "How Loop works", message: nil) {
                OnboardingSymbol(symbolName: "hand.tap.fill")
            } footer: {
                VStack(alignment: .leading, spacing: 18) {
                    OnboardingPoint(
                        symbolName: "storefront.fill", title: "Find a place",
                        message: "Browse the programs near you and join the ones you like in one tap.")
                    OnboardingPoint(
                        symbolName: "wave.3.right", title: "Tap at the counter",
                        message: "Staff tap your phone or scan your card, and your stamp lands in seconds.")
                    OnboardingPoint(
                        symbolName: "gift.fill", title: "Get rewarded",
                        message: "Fill a card and your free coffee, bowl or haircut is waiting.")
                }
            }
        case .location:
            OnboardingPage(
                title: "See what's near you",
                message: "With your location, Loop sorts places by distance and shows them on the map."
            ) {
                OnboardingSymbol(symbolName: "location.fill")
            } footer: {
                OnboardingPoint(
                    symbolName: "lock.shield.fill", title: "It stays on your phone",
                    message: "Loop never sends your location to our servers or to any business.")
            }
        case .notifications:
            OnboardingPage(
                title: "Know when a reward is ready",
                message:
                    "Loop can notify you when a stamp lands, a reward is ready, or a place you've joined has an offer."
            ) {
                OnboardingSymbol(symbolName: "bell.badge.fill")
            } footer: {
                OnboardingPoint(
                    symbolName: "slider.horizontal.3", title: "You stay in control",
                    message: "Turn offers off for any business, or all of them, whenever you like.")
            }
        }
    }

    // MARK: - Actions

    @ViewBuilder private var actions: some View {
        switch step {
        case .welcome:
            primaryButton("Get started", action: advance)
        case .howItWorks:
            primaryButton("Continue", action: advance)
        case .location:
            if app.location.authorization == .notDetermined {
                primaryButton("Use my location") {
                    app.requestLocationAccess()
                }
                secondaryButton("Not now", action: advance)
            } else {
                primaryButton("Continue", action: advance)
            }
        case .notifications:
            if app.notifications.authorization == .notDetermined {
                primaryButton("Turn on notifications") {
                    Task {
                        isRequestingNotifications = true
                        await app.requestNotificationAccess()
                        isRequestingNotifications = false
                        finish()
                    }
                }
                .disabled(isRequestingNotifications)
                secondaryButton("Not now", action: finish)
            } else {
                primaryButton("Start exploring", action: finish)
            }
        }
    }

    private func primaryButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 30)
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
    }

    private func secondaryButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.subheadline.weight(.medium))
            .padding(.vertical, 4)
    }

    private func advance() {
        guard let next = Step(rawValue: step.rawValue + 1) else {
            finish()
            return
        }
        withAnimation(.snappy) {
            step = next
        }
    }

    private func finish() {
        app.preferences.hasCompletedOnboarding = true
    }
}

/// The shared layout of an onboarding page: artwork, title, message, optional extra content.
private struct OnboardingPage<Artwork: View, Footer: View>: View {
    let title: String
    let message: String?
    @ViewBuilder let artwork: Artwork
    @ViewBuilder let footer: Footer

    init(
        title: String,
        message: String?,
        @ViewBuilder artwork: () -> Artwork,
        @ViewBuilder footer: () -> Footer = { EmptyView() }
    ) {
        self.title = title
        self.message = message
        self.artwork = artwork()
        self.footer = footer()
    }

    var body: some View {
        VStack(spacing: 22) {
            artwork
                .frame(height: 210)
            VStack(spacing: 10) {
                Text(title)
                    .font(.largeTitle.weight(.bold))
                    .multilineTextAlignment(.center)
                    .accessibilityAddTraits(.isHeader)
                if let message {
                    Text(message)
                        .font(.body)
                        .foregroundStyle(.secondary)
                        .multilineTextAlignment(.center)
                }
            }
            footer
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}

private struct OnboardingSymbol: View {
    let symbolName: String

    var body: some View {
        Image(systemName: symbolName)
            .font(.system(size: 72))
            .foregroundStyle(.tint)
            .frame(width: 168, height: 168)
            .background(.tint.opacity(0.13), in: .circle)
            .accessibilityHidden(true)
    }
}

private struct OnboardingPoint: View {
    let symbolName: String
    let title: String
    let message: String

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Image(systemName: symbolName)
                .font(.title3)
                .foregroundStyle(.tint)
                .frame(width: 36)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.headline)
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Three example cards fanned out, as the welcome artwork.
private struct OnboardingCardFan: View {
    var body: some View {
        let examples = Array(SampleData.businesses.prefix(3))

        ZStack {
            if examples.isEmpty {
                OnboardingSymbol(symbolName: "wallet.pass.fill")
            } else {
                ForEach(Array(examples.enumerated()), id: \.element.id) { index, business in
                    LoyaltyCardView(
                        business: business, stamps: min(3 + index * 2, business.program.stampsRequired - 1)
                    )
                    .frame(width: 300)
                    .scaleEffect(0.62)
                    .rotationEffect(.degrees(Double(index - 1) * 9))
                    .offset(x: CGFloat(index - 1) * 46, y: CGFloat(abs(index - 1)) * 14)
                    .zIndex(index == 1 ? 1 : 0)
                }
            }
        }
        .accessibilityHidden(true)
    }
}

private struct StepDots: View {
    let current: Int
    let count: Int

    var body: some View {
        HStack(spacing: 7) {
            ForEach(0..<count, id: \.self) { index in
                Capsule()
                    .fill(index == current ? AnyShapeStyle(.tint) : AnyShapeStyle(.quaternary))
                    .frame(width: index == current ? 20 : 7, height: 7)
            }
        }
        .animation(.snappy, value: current)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Step \(current + 1) of \(count)")
    }
}

#Preview("Onboarding") {
    OnboardingView()
        .environment(AppModel.preview())
}
